-- News-only follow-up after observed production failures. Publication guards unchanged.
alter table public.news_articles add column analysis_input_hash text;
alter table public.news_articles add column analysis_revision text;
alter table public.news_articles add column feed_fingerprint text;
alter table public.news_articles add column document_checked_at timestamptz;
create table public.news_efficiency_rollout_backup(article_id bigint primary key, previous jsonb not null);
alter table public.news_efficiency_rollout_backup enable row level security;
revoke all on public.news_efficiency_rollout_backup from public,anon,authenticated;
grant all on public.news_efficiency_rollout_backup to service_role;
insert into public.news_efficiency_rollout_backup select a.id,to_jsonb(a) from public.news_articles a where a.status='draft' and greatest(a.source_published_at,a.source_updated_at)>=now()-interval '36 hours';
-- One bounded corrective opportunity for official documents affected by old generation bugs.
-- Attempt receipts are retained, and the daily compute budget is NOT reset.
update public.news_articles a set analysis_attempts=0,analysis_status='pending',queue_state='retry',queue_reason='generation_fix_v13',next_analysis_at=now()
from public.news_sources s where s.id=a.source_id and s.source_kind='primary' and a.status='draft'
and greatest(a.source_published_at,a.source_updated_at)>=now()-interval '36 hours'
and a.queue_state in ('failed','held') and a.analysis_notes ~ '(unsupported_entity|insufficient_independent_evidence|invalid_gujarati)';

create or replace function public.samaj_claim_articles(p_target bigint default null)
returns setof public.news_articles language plpgsql set search_path='' as $$
begin
 -- Bounded recovery; old sources stay in the archive and remain evidence-searchable.
 update public.news_processing_attempts p set status='abandoned',finished_at=now(),reason='lease_expired'
 where p.status='running' and p.created_at<now()-interval '4 minutes';
 update public.news_articles set queue_state=case when analysis_attempts>=3 then 'failed' else 'retry' end,
 analysis_status=case when analysis_attempts>=3 then 'rejected' else 'pending' end,queue_reason='lease_expired',analysis_lease=null,lease_until=null
 where status='draft' and queue_state='processing' and lease_until<now();
 update public.news_articles set queue_state='archived',queue_reason='outside_fresh_publication_window',analysis_status=case when analysis_status='pending' then 'rejected' else analysis_status end
 where status='draft' and queue_state in ('queued','retry','held') and greatest(source_published_at,source_updated_at)<now()-interval '36 hours';
 return query with picked as (
 select a.id from public.news_articles a join public.news_sources s on s.id=a.source_id and s.active
 where a.status='draft' and a.analysis_status='pending' and (a.analysis_attempts<3 or (a.queue_state='held' and a.queue_reason='evidence'))
 and a.selection_outcome in ('major','useful') and a.duplicate_of is null
 and a.queue_state in ('queued','retry','held') and a.next_analysis_at<=now() and (a.lease_until is null or a.lease_until<now())
 and greatest(a.source_published_at,a.source_updated_at) between now()-interval '36 hours' and now()
 and (p_target is null or a.id=p_target)
 -- Ranking + bounded age boost + preference for first attempts prevents retry starvation.
 order by a.importance_score+least(20,extract(epoch from now()-a.created_at)/3600)::int-(a.analysis_attempts*5) desc,
 a.created_at asc limit 2 for update of a skip locked)
 update public.news_articles a set analysis_lease=gen_random_uuid(),lease_until=now()+interval '4 minutes',queue_state='processing'
 from picked where a.id=picked.id returning a.*;
end $$;
create or replace function public.samaj_evidence_candidates(p_article bigint,p_limit integer default 6)
returns jsonb language sql stable set search_path='' as $$
 with original as (select * from public.news_articles where id=p_article),
 terms as (select string_agg(distinct w,' | ') as q from original,
 regexp_split_to_table(lower(original_title),'[^a-z0-9]+')w
 where length(w)>=4 and w not in ('says','said','with','from','that','this','have','will','after','before','about','into','more','than','what','amid','news','these','their','could','would','which','announces','announced','global','world','market','markets','stock','stocks','economy','economic','report','reports','latest','major','today','first','second','concerns','investment','investments','financial')),
 candidates as (select d.*,s.name,s.source_kind,s.origin_group,s.owned_entities,s.allowed_hosts,s.independence_confirmed,
 ts_rank_cd(to_tsvector('english',coalesce(d.original_title,'')||' '||coalesce(d.source_excerpt,'')),to_tsquery('english',terms.q)) as rank
 from public.news_articles d join public.news_sources s on s.id=d.source_id cross join terms
 where d.id<>p_article and terms.q is not null and s.active and length(d.source_excerpt)>=45
 and (s.source_kind='primary' or s.independence_confirmed)
 and to_tsvector('english',coalesce(d.original_title,'')||' '||coalesce(d.source_excerpt,''))@@to_tsquery('english',terms.q)
 order by rank desc,d.source_published_at desc limit least(greatest(p_limit,1),12))
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',original_title,'excerpt',source_excerpt,'url',original_url,'published',source_published_at,
 'publisher',name,'source_kind',source_kind,'origin_group',origin_group,'owned_entities',owned_entities,'allowed_hosts',allowed_hosts,'independence_confirmed',independence_confirmed,
 'historical',source_published_at<(select source_published_at-interval '7 days' from original),'retrievalRank',rank)),'[]'::jsonb) from candidates;
$$;
create function public.samaj_reserve_analysis_v2(p_article bigint,p_lease uuid,p_hash text) returns jsonb language plpgsql set search_path='' as $$
declare spent integer; running integer; daily integer; a public.news_articles; tries integer; reset_at timestamptz;
begin
 perform pg_advisory_xact_lock(21112026);
 select * into a from public.news_articles where id=p_article and analysis_lease=p_lease and lease_until>now() for update;
 if not found then return jsonb_build_object('reserved',false,'reason','lease_lost');end if;
 if p_hash !~ '^[a-f0-9]{64}$' then raise exception 'invalid_evidence_hash';end if;
 tries:=case when a.analysis_input_hash is not null and a.analysis_input_hash<>p_hash then 0 else a.analysis_attempts end;
 if tries>=3 then return jsonb_build_object('reserved',false,'reason','attempt_limit');end if;
 select coalesce(sum(coalesce(charged_neurons,reserved_neurons)),0),count(*) filter(where status='running'),count(*) into spent,running,daily
 from public.news_processing_attempts where created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';
 reset_at:=(date_trunc('day',now() at time zone 'UTC')+interval '1 day 5 minutes') at time zone 'UTC';
 if spent+1800>7500 or daily>=60 then
 return jsonb_build_object('reserved',false,'reason',case when running>0 and daily<60 then 'capacity_reserved' else 'quota_exhausted' end,'next_at',case when running>0 and daily<60 then now()+interval '5 minutes' else reset_at end);end if;
 insert into public.news_processing_attempts(article_id,lease) values(p_article,p_lease) on conflict(lease) do nothing;
 if not found then return jsonb_build_object('reserved',false,'reason','lease_already_reserved');end if;
 update public.news_articles set analysis_attempts=tries+1,analysis_input_hash=p_hash,analysis_revision='production-v1.3' where id=p_article and analysis_lease=p_lease;
 return jsonb_build_object('reserved',true,'attempts',tries+1);
end $$;
revoke all on function public.samaj_reserve_analysis_v2(bigint,uuid,text) from public,anon,authenticated;
grant execute on function public.samaj_reserve_analysis_v2(bigint,uuid,text) to service_role;

create or replace function public.samaj_refresh_status() returns jsonb language plpgsql set search_path='' as $$
declare c timestamptz; a timestamptz; p timestamptz; edition date; pending integer;held integer;oldest timestamptz;state text;msg text;
begin
 select max(completed_at) into c from public.news_ingest_runs where status in ('success','partial');
 select max(created_at) into a from public.news_analysis_runs where status='success';
 select max(published_at) into p from public.news_articles where status='published';
 select max(edition_date) into edition from public.news_editions where status='published';
 select count(*),min(created_at) into pending,oldest from public.news_articles where status='draft' and queue_state in ('queued','retry','processing');
 select count(*) into held from public.news_articles where status='draft' and queue_state='held';
 state:=case when (now() at time zone 'Asia/Kolkata')::time<time '07:00' then 'preparing'
 when edition=(now() at time zone 'Asia/Kolkata')::date then 'published' else 'no_verified_edition' end;
 msg:=case state when 'published' then 'આજની ચકાસેલી આવૃત્તિ ઉપલબ્ધ છે. નવા યોગ્ય સમાચાર મળતાં અપડેટ થાય છે.'
 when 'preparing' then 'સવારની આવૃત્તિ માટે સમાચારની તપાસ ચાલી રહી છે. પ્રકાશનનો સમય સવારે ૭ વાગ્યે છે.'
 else 'આજની નવી ચકાસેલી આવૃત્તિ હજી ઉપલબ્ધ નથી. નીચેના લેખોની મૂળ પ્રકાશન તારીખ જુઓ; નવા પુરાવા મળતાં અપડેટ થશે.' end;
 insert into public.news_update_status values(1,now(),c,a,p,edition,case when c>now()-interval '90 minutes' then 'healthy' else 'stale' end,
 case when a>now()-interval '3 hours' then 'healthy' when pending>0 then 'stale' when held>0 then 'awaiting_evidence' else 'no_eligible_work' end,state,pending,held,oldest,msg)
 on conflict(id) do update set checked_at=excluded.checked_at,last_collection=excluded.last_collection,last_analysis=excluded.last_analysis,last_publication=excluded.last_publication,latest_edition=excluded.latest_edition,
 collection_state=excluded.collection_state,analysis_state=excluded.analysis_state,publication_state=excluded.publication_state,queue_pending=excluded.queue_pending,queue_held=excluded.queue_held,oldest_pending=excluded.oldest_pending,message_gu=excluded.message_gu;
 insert into public.news_pipeline_alerts(code,active,details) values
 ('collection_stale',coalesce(c<now()-interval '90 minutes',true),jsonb_build_object('last_success',c)),
 ('analysis_stale',pending>0 and coalesce(a<now()-interval '3 hours',true),jsonb_build_object('last_success',a,'pending',pending)),
 ('missed_daily_edition',state='no_verified_edition',jsonb_build_object('latest_edition',edition)),
 ('queue_age',coalesce(oldest<now()-interval '3 hours',false),jsonb_build_object('oldest',oldest))
 on conflict(code) do update set active=excluded.active,last_seen=now(),details=excluded.details;
 return (select to_jsonb(s) from public.news_update_status s where id=1);
end $$;
create or replace function public.samaj_pipeline_health() returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('status',(select to_jsonb(s) from public.news_update_status s where id=1),
 'queue',(select jsonb_object_agg(queue_state,n) from(select queue_state,count(*) n from public.news_articles where status='draft' group by queue_state)q),
 'analysis_stale',(select analysis_state='stale' from public.news_update_status where id=1),
 'last_attempt',(select max(created_at) from public.news_processing_attempts),
 'attempts_today',(select count(*) from public.news_processing_attempts where created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC'),
 'neurons_reserved_today',(select coalesce(sum(coalesce(charged_neurons,reserved_neurons)),0) from public.news_processing_attempts where created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC'),
 'active_alerts',(select coalesce(jsonb_agg(to_jsonb(a)),'[]') from public.news_pipeline_alerts a where active),
 'failed_sources',(select coalesce(jsonb_agg(jsonb_build_object('name',name,'error',last_error,'last_success',last_success_at)),'[]') from public.news_sources where active and last_error is not null));
$$;
select public.samaj_refresh_status();

-- Advertised official feeds, live-probed 2026-11-03. RDF support is deployed with this change.
insert into public.news_sources(name,homepage_url,feed_url,default_category,source_kind,origin_group,owned_entities,allowed_hosts,coverage,provenance_note,source_timezone,active,independence_confirmed)
select 'Reserve Bank of Australia','https://www.rba.gov.au/','https://www.rba.gov.au/rss/rss-cb-media-releases.xml','Finance','primary','rba',array['Reserve Bank of Australia','RBA'],array['www.rba.gov.au'],array['economy-finance'],'Official RSS 1.0 feed advertised at /updates/rss-feeds.html; attributed policy announcements. Polled every 30 minutes; publishes when a decision or release occurs.','Australia/Sydney',true,false
where not exists(select 1 from public.news_sources where feed_url='https://www.rba.gov.au/rss/rss-cb-media-releases.xml');
insert into public.news_sources(name,homepage_url,feed_url,default_category,source_kind,origin_group,owned_entities,allowed_hosts,coverage,provenance_note,source_timezone,active,independence_confirmed)
select 'US Securities and Exchange Commission','https://www.sec.gov/','https://www.sec.gov/news/pressreleases.rss','Finance','primary','us-sec',array['SEC','Securities and Exchange Commission'],array['www.sec.gov'],array['economy-finance','companies-jobs'],'Official press-release feed advertised at /about/rss-feeds; allegations remain attributed, not adjudicated findings. Polled every 30 minutes; publishes on release.','UTC',true,false
where not exists(select 1 from public.news_sources where feed_url='https://www.sec.gov/news/pressreleases.rss');
