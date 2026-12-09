-- News-only operations. The existing evidence_ok, auto_quality_ok and publication
-- trigger are deliberately preserved. No MyTask tables, jobs or auth are changed.
alter table public.news_articles add column queue_state text not null default 'queued'
 check(queue_state in ('queued','processing','retry','held','archived','completed','failed'));
alter table public.news_articles add column queue_reason text;
alter table public.news_articles add column evidence_checked_at timestamptz;
alter table public.news_sources add column coverage text[] not null default '{}';
alter table public.news_sources add column provenance_note text;
alter table public.news_sources add column poll_minutes integer not null default 30 check(poll_minutes>=15);
alter table public.news_sources add column source_timezone text not null default 'UTC';
alter table public.news_sources add column last_item_at timestamptz;
alter table public.news_sources add column last_item_count integer;
create table public.news_processing_attempts(
 id bigint generated always as identity primary key, article_id bigint not null references public.news_articles(id),
 lease uuid not null unique, created_at timestamptz not null default now(),finished_at timestamptz,
 status text not null default 'running',reason text, reserved_neurons integer not null default 1800,
 charged_neurons integer,usage jsonb);
create table public.news_pipeline_runs(
 id bigint generated always as identity primary key, stage text not null,started_at timestamptz not null default now(),
 completed_at timestamptz,status text not null default 'running',claimed integer not null default 0,
 processed integer not null default 0,published integer not null default 0,details jsonb not null default '{}');
create table public.news_verification_searches(
 id bigint generated always as identity primary key,article_id bigint not null references public.news_articles(id),
 searched_at timestamptz not null default now(),candidate_ids bigint[] not null default '{}',outcome text not null,reason text);
create table public.news_pipeline_alerts(
 code text primary key,active boolean not null,first_seen timestamptz not null default now(),last_seen timestamptz not null default now(),details jsonb);
create table public.news_update_status(
 id integer primary key check(id=1),checked_at timestamptz not null default now(),
 last_collection timestamptz,last_analysis timestamptz,last_publication timestamptz,latest_edition date,
 collection_state text,analysis_state text,publication_state text,queue_pending integer,queue_held integer,oldest_pending timestamptz,message_gu text);
create table public.news_queue_rollout_backup(article_id bigint primary key,previous jsonb not null);
insert into public.news_queue_rollout_backup select id,jsonb_build_object('analysis_status',analysis_status,'analysis_notes',analysis_notes,'next_analysis_at',next_analysis_at) from public.news_articles where status='draft';
do $$ declare t text;begin
 foreach t in array array['news_processing_attempts','news_pipeline_runs','news_verification_searches','news_pipeline_alerts','news_update_status','news_queue_rollout_backup'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon,authenticated',t);
 execute format('grant all on public.%I to service_role',t);
 end loop;end $$;
grant usage,select on sequence public.news_processing_attempts_id_seq,public.news_pipeline_runs_id_seq,public.news_verification_searches_id_seq to service_role;
grant select on public.news_update_status to anon,authenticated;
create policy news_status_public on public.news_update_status for select to anon,authenticated using(id=1);
create index news_processing_attempts_day on public.news_processing_attempts(created_at);
create index news_queue_due on public.news_articles(next_analysis_at,importance_score desc) where status='draft' and queue_state in ('queued','retry','held');
create index news_evidence_search on public.news_articles using gin(to_tsvector('english',coalesce(original_title,'')||' '||coalesce(source_excerpt,'')));
create unique index news_unique_published_event on public.news_articles(event_key) where status='published' and event_key is not null;

update public.news_articles set queue_state='completed' where status='published';
update public.news_articles set queue_state='archived',queue_reason='outside_fresh_publication_window',analysis_status=case when analysis_status='pending' then 'rejected' else analysis_status end
 where status='draft' and greatest(source_published_at,source_updated_at)<now()-interval '36 hours';
update public.news_articles set queue_state='retry',analysis_status='pending',next_analysis_at=now(),queue_reason='recoverable_generation_error'
 where status='draft' and greatest(source_published_at,source_updated_at)>=now()-interval '36 hours' and analysis_status='rejected' and analysis_attempts<3
 and analysis_notes ~ '(unsupported_entity|unsupported_claim_quote|invalid_gujarati)';
update public.news_articles set queue_state='failed',queue_reason='previous_rejection' where status='draft' and analysis_status='rejected' and queue_state='queued';

create or replace function public.samaj_evidence_candidates(p_article bigint,p_limit integer default 6)
returns jsonb language sql stable set search_path='' as $$
 with original as (select * from public.news_articles where id=p_article),
 terms as (select string_agg(distinct w,' | ') as q from original,
 regexp_split_to_table(lower(original_title),'[^a-z0-9]+')w
 where length(w)>=4 and w not in ('says','said','with','from','that','this','have','will','after','before','about','into','more','than','what','amid','news','these','their','could','would','which','announces','announced')),
 candidates as (select d.*,s.name,s.source_kind,s.origin_group,s.owned_entities,s.allowed_hosts,s.independence_confirmed,
 ts_rank_cd(to_tsvector('english',coalesce(d.original_title,'')||' '||coalesce(d.source_excerpt,'')),to_tsquery('english',terms.q)) as rank
 from public.news_articles d join public.news_sources s on s.id=d.source_id cross join terms
 where d.id<>p_article and terms.q is not null and s.active and length(d.source_excerpt)>=45
 and (s.source_kind='primary' or s.independence_confirmed)
 and to_tsvector('english',coalesce(d.original_title,'')||' '||coalesce(d.source_excerpt,''))@@to_tsquery('english',terms.q)
 order by rank desc,d.source_published_at desc limit least(greatest(p_limit,1),6))
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',original_title,'excerpt',source_excerpt,'url',original_url,'published',source_published_at,
 'publisher',name,'source_kind',source_kind,'origin_group',origin_group,'owned_entities',owned_entities,'allowed_hosts',allowed_hosts,'independence_confirmed',independence_confirmed,
 'historical',source_published_at<(select source_published_at-interval '7 days' from original),'retrievalRank',rank)),'[]'::jsonb) from candidates;
$$;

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
 where a.status='draft' and a.analysis_status='pending' and a.analysis_attempts<3
 and a.selection_outcome in ('major','useful') and a.duplicate_of is null
 and a.queue_state in ('queued','retry','held') and a.next_analysis_at<=now() and (a.lease_until is null or a.lease_until<now())
 and greatest(a.source_published_at,a.source_updated_at) between now()-interval '36 hours' and now()
 and (p_target is null or a.id=p_target)
 -- Ranking + bounded age boost + preference for first attempts prevents retry starvation.
 order by a.importance_score+least(20,extract(epoch from now()-a.created_at)/3600)::int-(a.analysis_attempts*5) desc,
 a.created_at asc limit 2 for update of a skip locked)
 update public.news_articles a set analysis_lease=gen_random_uuid(),lease_until=now()+interval '4 minutes',queue_state='processing',queue_reason=null
 from picked where a.id=picked.id returning a.*;
end $$;

create function public.samaj_reserve_analysis(p_article bigint,p_lease uuid) returns boolean language plpgsql set search_path='' as $$
declare spent integer;begin
 perform pg_advisory_xact_lock(21112026);
 if not exists(select 1 from public.news_articles where id=p_article and analysis_lease=p_lease and lease_until>now() and analysis_attempts<3) then return false;end if;
 select coalesce(sum(coalesce(charged_neurons,reserved_neurons)),0) into spent from public.news_processing_attempts where created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';
 -- Free-allocation budget; 2,500-neuron account headroom. Unknown usage is not refunded.
 if spent+1800>7500 or (select count(*) from public.news_processing_attempts where created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC')>=60 then return false;end if;
 insert into public.news_processing_attempts(article_id,lease) values(p_article,p_lease) on conflict(lease) do nothing;
 if not found then return false;end if;
 update public.news_articles set analysis_attempts=analysis_attempts+1 where id=p_article and analysis_lease=p_lease;
 return true;
end $$;

create function public.samaj_finish_analysis(p_article bigint,p_lease uuid,p_result jsonb) returns jsonb language plpgsql set search_path='' as $$
declare a public.news_articles; e jsonb; c jsonb; i integer:=0; d jsonb:=p_result->'draft'; x jsonb:=p_result->'intelligence'; duplicate_id bigint;
begin
 select * into a from public.news_articles where id=p_article and analysis_lease=p_lease and lease_until>now() and status='draft' for update;
 if not found then raise exception 'lease_lost';end if;
 if p_result->'quality'->>'version'<>'gu-evidence-v3' or p_result->'quality'->>'passed'<>'true' then raise exception 'invalid_quality_receipt';end if;
 perform pg_advisory_xact_lock(hashtextextended(x->>'eventKey',0));
 select id into duplicate_id from public.news_articles where id<>p_article and event_key=x->>'eventKey' and (status='published' or (analysis_status='review' and news_internal.auto_quality_ok(news_articles))) order by id limit 1;
 if duplicate_id is not null then
 update public.news_articles set duplicate_of=duplicate_id,analysis_status='rejected',queue_state='held',queue_reason='duplicate_event',analysis_lease=null,lease_until=null where id=p_article;
 return jsonb_build_object('status','duplicate','duplicate_of',duplicate_id);end if;
 delete from public.news_claim_evidence where article_id=p_article;
 for c in select value from jsonb_array_elements(x->'claims') loop
 for e in select value from jsonb_array_elements(c->'evidence') loop
 insert into public.news_claim_evidence(article_id,source_article_id,claim_index,claim_text,claim_kind,quote,evidence_url,publisher,origin_group,source_type)
 values(p_article,(e->>'articleId')::bigint,i,c->>'text',c->>'kind',e->>'quote',e->>'url',e->>'publisher',e->>'origin',case when (e->>'primary')::boolean then 'primary' else 'independent' end);
 end loop;i:=i+1;end loop;
 update public.news_articles set title_gu=d->>'title',description_gu=d->>'description',overview_gu=d->>'overview',why_gu=d->>'why',human_impact_gu=d->>'humanImpact',outlook_gu=d->>'outlook',
 supply_chain_analysis='[]',analysis_model=p_result->>'model',analysis_status='review',analyzed_at=now(),quality_check=p_result->'quality',intelligence=x,
 main_topics=array(select jsonb_array_elements_text(x->'topics')),selection_outcome=x->>'selection',event_key=x->>'eventKey',evidence_state=x->>'evidenceState',
 evidence_checked_at=now(),queue_state='completed',queue_reason='quality_passed',analysis_notes='Exact source evidence, attribution, quantities, Gujarati and conditional relationships checked',analysis_lease=null,lease_until=null
 where id=p_article returning * into a;
 if not news_internal.auto_quality_ok(a) then raise exception 'database_quality_gate_rejected';end if;
 insert into public.news_analysis_runs(article_id,status,model,notes) values(p_article,'success',p_result->>'model','gu-evidence-v3 / production-v1.2 passed');
 return jsonb_build_object('status','quality_passed');
end $$;

create function public.samaj_refresh_status() returns jsonb language plpgsql set search_path='' as $$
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
 case when a>now()-interval '3 hours' then 'healthy' when pending>0 then 'stale' else 'no_eligible_work' end,state,pending,held,oldest,msg)
 on conflict(id) do update set checked_at=excluded.checked_at,last_collection=excluded.last_collection,last_analysis=excluded.last_analysis,last_publication=excluded.last_publication,latest_edition=excluded.latest_edition,
 collection_state=excluded.collection_state,analysis_state=excluded.analysis_state,publication_state=excluded.publication_state,queue_pending=excluded.queue_pending,queue_held=excluded.queue_held,oldest_pending=excluded.oldest_pending,message_gu=excluded.message_gu;
 insert into public.news_pipeline_alerts(code,active,details) values
 ('collection_stale',coalesce(c<now()-interval '90 minutes',true),jsonb_build_object('last_success',c)),
 ('analysis_stale',coalesce(a<now()-interval '3 hours',true),jsonb_build_object('last_success',a,'pending',pending)),
 ('missed_daily_edition',state='no_verified_edition',jsonb_build_object('latest_edition',edition)),
 ('queue_age',coalesce(oldest<now()-interval '3 hours',false),jsonb_build_object('oldest',oldest))
 on conflict(code) do update set active=excluded.active,last_seen=now(),details=excluded.details;
 return (select to_jsonb(s) from public.news_update_status s where id=1);
end $$;
create or replace function public.samaj_pipeline_health() returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('status',(select to_jsonb(s) from public.news_update_status s where id=1),
 'queue',(select jsonb_object_agg(queue_state,n) from(select queue_state,count(*) n from public.news_articles where status='draft' group by queue_state)q),
 'analysis_stale',coalesce((select max(created_at)<now()-interval '3 hours' from public.news_analysis_runs where status='success'),true),
 'last_attempt',(select max(created_at) from public.news_processing_attempts),
 'attempts_today',(select count(*) from public.news_processing_attempts where created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC'),
 'neurons_reserved_today',(select coalesce(sum(coalesce(charged_neurons,reserved_neurons)),0) from public.news_processing_attempts where created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC'),
 'active_alerts',(select coalesce(jsonb_agg(to_jsonb(a)),'[]') from public.news_pipeline_alerts a where active),
 'failed_sources',(select coalesce(jsonb_agg(jsonb_build_object('name',name,'error',last_error,'last_success',last_success_at)),'[]') from public.news_sources where active and last_error is not null));
$$;
-- Keep all mutation and operational functions inaccessible to public clients.
revoke all on function public.samaj_evidence_candidates(bigint,integer),public.samaj_reserve_analysis(bigint,uuid),public.samaj_finish_analysis(bigint,uuid,jsonb),public.samaj_refresh_status() from public,anon,authenticated;
grant execute on function public.samaj_evidence_candidates(bigint,integer),public.samaj_reserve_analysis(bigint,uuid),public.samaj_finish_analysis(bigint,uuid,jsonb),public.samaj_refresh_status() to service_role;
select public.samaj_refresh_status();
