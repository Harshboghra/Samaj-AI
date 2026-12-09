-- Additive news-only upgrade. Legacy articles and MyTask resources are retained.
alter table public.news_sources add column if not exists source_kind text not null default 'publisher' check(source_kind in ('publisher','primary'));
alter table public.news_sources add column if not exists origin_group text;
alter table public.news_sources add column if not exists owned_entities text[] not null default '{}';
alter table public.news_sources add column if not exists allowed_hosts text[] not null default '{}';
alter table public.news_sources add column if not exists independence_confirmed boolean not null default false;
alter table public.news_sources add column if not exists last_error text;
alter table public.news_sources add column if not exists last_success_at timestamptz;
update public.news_sources set origin_group='bbc' where name like 'BBC %';
update public.news_sources set source_kind='primary',origin_group='google',owned_entities=array['Google','Gemini','DeepMind'],allowed_hosts=array['blog.google'] where name='Google Blog';
update public.news_sources set source_kind='primary',origin_group='federal-reserve',owned_entities=array['Federal Reserve','FOMC','Federal Open Market Committee','Board'],allowed_hosts=array['www.federalreserve.gov'] where name='Federal Reserve Monetary Policy';

create table public.news_topics(
 slug text primary key check(slug in ('commodities','ai-technology','companies-jobs','education-skills','economy-finance','countries-trade')),
 name_gu text not null, name_en text not null, position smallint unique not null
);
insert into public.news_topics values
 ('commodities','સોનું, ચાંદી અને કોમોડિટીઝ','Gold, Silver & Commodities',1),
 ('ai-technology','AI અને ટેકનોલોજી','AI & Technology',2),
 ('companies-jobs','મોટી કંપનીઓ, નોકરી અને છટણી','Big Companies, Jobs & Layoffs',3),
 ('education-skills','શિક્ષણ અને ભવિષ્યની કુશળતા','Education & Future Skills',4),
 ('economy-finance','વૈશ્વિક અર્થતંત્ર, ડોલર અને નાણાં','Global Economy, Dollar & Finance',5),
 ('countries-trade','દેશો, વેપાર અને મોટા નિર્ણયો','Countries, Trade & Major Decisions',6);

alter table public.news_articles add column if not exists main_topics text[] not null default '{}';
alter table public.news_articles add constraint news_main_topics_known check(main_topics <@ array['commodities','ai-technology','companies-jobs','education-skills','economy-finance','countries-trade']::text[]);
alter table public.news_articles add column if not exists selection_outcome text not null default 'hold' check(selection_outcome in ('major','useful','hold','reject'));
alter table public.news_articles add column if not exists importance_score smallint not null default 0 check(importance_score between 0 and 100);
alter table public.news_articles add column if not exists score_breakdown jsonb not null default '{}';
alter table public.news_articles add column if not exists intelligence jsonb;
alter table public.news_articles add column if not exists event_key text;
alter table public.news_articles add column if not exists evidence_state text not null default 'legacy_attributed' check(evidence_state in ('legacy_attributed','pending','primary_document','corroborated','disputed','insufficient'));
alter table public.news_articles add column if not exists duplicate_of bigint references public.news_articles(id);
alter table public.news_articles add column if not exists source_updated_at timestamptz;
alter table public.news_articles add column if not exists content_fingerprint text;
create index news_articles_topics_idx on public.news_articles using gin(main_topics);
create index news_articles_event_idx on public.news_articles(event_key);
create index news_articles_selection_idx on public.news_articles(selection_outcome,importance_score desc,source_published_at desc) where status='draft';
create index news_articles_search_idx on public.news_articles using gin(to_tsvector('simple',coalesce(original_title,'')||' '||title_gu||' '||description_gu||' '||coalesce(source_excerpt,'')));

create table public.news_claim_evidence(
 id bigint generated always as identity primary key,
 article_id bigint not null references public.news_articles(id),
 source_article_id bigint not null references public.news_articles(id),
 claim_index integer not null check(claim_index>=0),
 claim_text text not null check(length(claim_text) between 20 and 400),
 claim_kind text not null check(claim_kind in ('attributed_report','confirmed_fact')),
 quote text not null check(length(quote) between 20 and 240),
 evidence_url text not null check(evidence_url like 'https://%'),
 publisher text not null, origin_group text not null,
 source_type text not null check(source_type in ('primary','independent')),
 checked_at timestamptz not null default now(),
 unique(article_id,claim_index,source_article_id)
);
create index news_claim_source_idx on public.news_claim_evidence(source_article_id);
create table public.news_subtopics(
 id bigint generated always as identity primary key, topic_slug text not null references public.news_topics(slug),
 slug text not null check(slug ~ '^[a-z0-9-]{3,90}$'), name_gu text not null,summary_gu text not null,
 state text not null default 'active' check(state in ('active','archived','merged')),
 merged_into bigint references public.news_subtopics(id),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(topic_slug,slug)
);
create table public.news_subtopic_articles(
 subtopic_id bigint not null references public.news_subtopics(id),article_id bigint not null references public.news_articles(id),
 primary key(subtopic_id,article_id)
);
create index news_subtopic_article_idx on public.news_subtopic_articles(article_id);
create index news_subtopic_merge_idx on public.news_subtopics(merged_into);
create table public.news_topic_versions(
 id bigint generated always as identity primary key,topic_slug text not null references public.news_topics(slug),
 version integer not null,summary_gu text not null,developments jsonb not null,
 evidence_article_ids bigint[] not null,fingerprints text[] not null,change_reason text not null,
 created_at timestamptz not null default now(),unique(topic_slug,version)
);
create table public.news_topic_reviews(
 id bigint generated always as identity primary key,topic_slug text not null references public.news_topics(slug),
 reviewed_at timestamptz not null default now(),changed boolean not null,reason text not null
);
create table public.news_pipeline_locks(name text primary key,token uuid not null,expires_at timestamptz not null);
create table public.news_content_history(
 id bigint generated always as identity primary key,article_id bigint not null references public.news_articles(id),
 recorded_at timestamptz not null default now(),previous jsonb not null,reason text not null
);
create index news_content_history_article_idx on public.news_content_history(article_id);

do $$ declare t text; begin
 foreach t in array array['news_topics','news_claim_evidence','news_subtopics','news_subtopic_articles','news_topic_versions','news_topic_reviews','news_pipeline_locks','news_content_history'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon,authenticated',t);
 execute format('grant all on public.%I to service_role',t);
 end loop;
end $$;
grant select on public.news_topics,public.news_claim_evidence,public.news_subtopics,public.news_subtopic_articles,public.news_topic_versions to anon,authenticated;
grant usage,select on sequence public.news_claim_evidence_id_seq,public.news_subtopics_id_seq,public.news_topic_versions_id_seq,public.news_topic_reviews_id_seq,public.news_content_history_id_seq to service_role;
create policy news_topics_read on public.news_topics for select to anon,authenticated using(true);
create policy news_claim_evidence_read on public.news_claim_evidence for select to anon,authenticated using(exists(select 1 from public.news_articles a where a.id=article_id and a.status='published'));
create policy news_subtopics_read on public.news_subtopics for select to anon,authenticated using(exists(select 1 from public.news_subtopic_articles m join public.news_articles a on a.id=m.article_id where m.subtopic_id=news_subtopics.id and a.status='published'));
create policy news_subtopic_articles_read on public.news_subtopic_articles for select to anon,authenticated using(exists(select 1 from public.news_articles a where a.id=article_id and a.status='published'));
create policy news_topic_versions_read on public.news_topic_versions for select to anon,authenticated using(not exists(select 1 from unnest(evidence_article_ids) x where not exists(select 1 from public.news_articles a where a.id=x and a.status='published')));

create or replace function public.samaj_pipeline_lock(p_name text,p_token uuid,p_release boolean default false)
returns boolean language plpgsql set search_path='' as $$
begin
 if p_name not in ('ingest','analyze') then raise exception 'Unknown news lock';end if;
 if p_release then delete from public.news_pipeline_locks where name=p_name and token=p_token;return found;end if;
 insert into public.news_pipeline_locks values(p_name,p_token,now()+interval '4 minutes')
 on conflict(name) do update set token=excluded.token,expires_at=excluded.expires_at where public.news_pipeline_locks.expires_at<now();
 return found;
end $$;
revoke all on function public.samaj_pipeline_lock(text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.samaj_pipeline_lock(text,uuid,boolean) to service_role;

-- Check real stored provenance and exact extractive support, not just an AI receipt.
create or replace function news_internal.evidence_ok(a public.news_articles)
returns boolean language sql stable set search_path='' as $$
 select coalesce(a.evidence_state in ('primary_document','corroborated')
 and a.intelligence->>'conflict'='false'
 and jsonb_typeof(a.intelligence->'claims')='array'
 and jsonb_array_length(a.intelligence->'claims') between 1 and 5
 and not exists(
 select 1 from jsonb_array_elements(a.intelligence->'claims') with ordinality c(value,n)
 where not exists(
 select 1 from public.news_claim_evidence e join public.news_articles d on d.id=e.source_article_id join public.news_sources s on s.id=d.source_id
 where e.article_id=a.id and e.claim_index=c.n-1 and e.claim_text=c.value->>'text'
 and e.claim_kind=c.value->>'kind' and e.evidence_url=d.original_url
 and position(lower(e.quote) in lower(coalesce(d.original_title,'')||' '||coalesce(d.source_excerpt,'')))>0
 and e.origin_group=s.origin_group and s.active
 and ((e.source_type='primary' and s.source_kind='primary' and e.claim_kind='attributed_report'
 and split_part(d.original_url,'/',3)=any(s.allowed_hosts)
 and exists(select 1 from unnest(s.owned_entities) entity where position(lower(entity) in lower(e.claim_text))>0))
 or (e.source_type='independent' and s.independence_confirmed and
 (select count(distinct e2.origin_group) from public.news_claim_evidence e2 join public.news_articles d2 on d2.id=e2.source_article_id join public.news_sources s2 on s2.id=d2.source_id
 where e2.article_id=a.id and e2.claim_index=e.claim_index and s2.independence_confirmed and s2.active
 and e2.origin_group=s2.origin_group and e2.evidence_url=d2.original_url
 and position(lower(e2.quote) in lower(coalesce(d2.original_title,'')||' '||coalesce(d2.source_excerpt,'')))>0)>=2))
 )),false);
$$;

create or replace function news_internal.auto_quality_ok(a public.news_articles)
returns boolean language sql stable set search_path='' as $$
 select coalesce(a.quality_check->>'version'='gu-evidence-v3' and a.quality_check->>'passed'='true'
 and a.quality_check->>'grounded'='true' and a.quality_check->>'gujaratiAccurate'='true' and a.quality_check->>'conditionalImpacts'='true'
 and a.analyzed_at is not null and a.source_published_at between now()-interval '36 hours' and now()
 and a.original_url ~ '^https://[^[:space:]]+$' and length(btrim(a.source_excerpt))>=45
 and a.selection_outcome in ('major','useful') and cardinality(a.main_topics)>0 and a.duplicate_of is null
 and news_internal.evidence_ok(a)
 and news_internal.gujarati_text(a.title_gu,16) and news_internal.gujarati_text(a.description_gu,30)
 and news_internal.gujarati_text(a.overview_gu,30) and news_internal.gujarati_text(a.why_gu,30)
 and news_internal.gujarati_text(a.human_impact_gu,30) and news_internal.gujarati_text(a.outlook_gu,30)
 and a.human_impact_gu ~ '(શક|શક્ય|નથી|જો |સંભવ|અનિશ્ચિત)' and a.outlook_gu ~ '(શક|શક્ય|નથી|જો |સંભવ|અનિશ્ચિત)',false);
$$;

create or replace function public.samaj_claim_articles(p_target bigint default null)
returns setof public.news_articles language sql set search_path='' as $$
 with picked as (select a.id from public.news_articles a join public.news_sources s on s.id=a.source_id and s.active
 where a.status='draft' and a.analysis_status='pending' and a.analysis_attempts<3
 and a.selection_outcome in ('major','useful') and a.duplicate_of is null
 and (s.source_kind='primary' or s.independence_confirmed)
 and (select count(*) from public.news_analysis_runs r where r.created_at >= date_trunc('day',now()))<24
 and a.next_analysis_at<=now() and (a.lease_until is null or a.lease_until<now())
 and a.source_published_at between now()-interval '36 hours' and now() and length(btrim(a.source_excerpt))>=45
 and (p_target is null or a.id=p_target)
 order by a.analysis_attempts,a.importance_score desc,a.source_published_at desc limit 1 for update of a skip locked)
 update public.news_articles a set analysis_lease=gen_random_uuid(),lease_until=now()+interval '4 minutes',analysis_attempts=a.analysis_attempts+1
 from picked where a.id=picked.id returning a.*;
$$;

create or replace function news_internal.guard_article_publication()
returns trigger language plpgsql set search_path='' as $$
begin
 if new.status='published' then
 if tg_op='INSERT' or old.status is distinct from 'published' then
 if new.publication_mode<>'automatic' or new.analysis_status<>'review' or new.auto_checked_at is null
 or new.verification_status not in ('official','cross_checked') or not news_internal.auto_quality_ok(new) then raise exception 'Evidence publication gate failed';end if;
 elsif (new.title_gu,new.description_gu,new.overview_gu,new.why_gu,new.human_impact_gu,new.outlook_gu,new.original_title,new.original_url,new.source_excerpt,new.intelligence,new.quality_check,new.evidence_state,new.verification_status)
 is distinct from (old.title_gu,old.description_gu,old.overview_gu,old.why_gu,old.human_impact_gu,old.outlook_gu,old.original_title,old.original_url,old.source_excerpt,old.intelligence,old.quality_check,old.evidence_state,old.verification_status) then
 raise exception 'Unpublish before editing and rerun evidence checks';
 end if;end if;return new;
end $$;
drop trigger news_publication_guard on public.news_articles;
create trigger news_publication_guard before insert or update on public.news_articles for each row execute function news_internal.guard_article_publication();

create or replace function news_internal.record_article_change()
returns trigger language plpgsql set search_path='' as $$
begin
 if (old.status,old.original_title,old.source_excerpt,old.intelligence,old.title_gu) is distinct from (new.status,new.original_title,new.source_excerpt,new.intelligence,new.title_gu) then
 insert into public.news_content_history(article_id,previous,reason) values(old.id,to_jsonb(old),'content_or_publication_change');end if;return new;
end $$;
create trigger news_content_audit after update on public.news_articles for each row execute function news_internal.record_article_change();

-- New public policy also retains honest legacy single_source publications.
drop policy news_articles_public_sourced on public.news_articles;
create policy news_articles_public_sourced on public.news_articles for select to anon,authenticated using(
 status='published' and published_at<=now() and (
 (evidence_state='legacy_attributed' and ((publication_mode='automatic' and verification_status='single_source' and auto_checked_at is not null and analysis_status='review') or (publication_mode='editorial' and analysis_status='approved' and reviewed_at is not null and verification_status in ('official','cross_checked'))))
 or (evidence_state in ('primary_document','corroborated') and publication_mode='automatic' and verification_status in ('official','cross_checked') and auto_checked_at is not null and quality_check->>'version'='gu-evidence-v3')));

create or replace function news_internal.refresh_topics()
returns jsonb language plpgsql set search_path='' as $$
declare t record; story record; v record; changed boolean; ids bigint[]; prints text[]; dev jsonb; sid bigint; n integer:=0;
begin
 perform pg_advisory_xact_lock(29102026);
 -- AI-created groups materialize only after evidence-gated publication.
 for story in select * from public.news_articles where status='published' and evidence_state in ('primary_document','corroborated') and intelligence->'subtopic' is not null and intelligence->'subtopic'<>'null'::jsonb loop
 if story.intelligence->>'selection'='major' or (select count(*) from public.news_articles b where b.status='published' and b.intelligence->'subtopic'->>'key'=story.intelligence->'subtopic'->>'key')>=2 then
 insert into public.news_subtopics(topic_slug,slug,name_gu,summary_gu,updated_at)
 values(story.intelligence->'subtopic'->>'topic',story.intelligence->'subtopic'->>'key',story.intelligence->'subtopic'->>'name',story.description_gu,story.published_at)
 on conflict(topic_slug,slug) do update set summary_gu=excluded.summary_gu,updated_at=excluded.updated_at,state='active' where public.news_subtopics.updated_at<excluded.updated_at
 returning id into sid;
 if sid is null then select id into sid from public.news_subtopics where topic_slug=story.intelligence->'subtopic'->>'topic' and slug=story.intelligence->'subtopic'->>'key';end if;
 insert into public.news_subtopic_articles values(sid,story.id) on conflict do nothing;
 end if;end loop;
 -- Archive groups whose evidence has all been retracted. Do not age out valid history.
 update public.news_subtopics s set state='archived' where s.state='active' and not exists(select 1 from public.news_subtopic_articles m join public.news_articles a on a.id=m.article_id where m.subtopic_id=s.id and a.status='published');
 for t in select slug from public.news_topics order by position loop
 select * into v from public.news_topic_versions where topic_slug=t.slug order by version desc limit 1;
 changed:=not found;
 if not changed then
 changed:=exists(select 1 from public.news_articles a where a.status='published' and a.evidence_state in ('primary_document','corroborated') and t.slug=any(a.main_topics)
 and not (coalesce(a.content_fingerprint,a.id::text)=any(v.fingerprints))
 and (a.selection_outcome='major' or a.intelligence->>'change' in ('correction','policy_change','major_decision')))
 or exists(select 1 from unnest(v.evidence_article_ids) x where not exists(select 1 from public.news_articles a where a.id=x and a.status='published'));
 end if;
 if changed then
 select array_agg(q.id order by q.source_published_at),array_agg(coalesce(q.content_fingerprint,q.id::text)),
 jsonb_agg(jsonb_build_object('article_id',q.id,'summary',q.description_gu,'source_url',q.original_url,'source_date',q.source_published_at,'kind','attributed_report','change',q.intelligence->>'change') order by q.source_published_at)
 into ids,prints,dev from (select a.* from public.news_articles a where a.status='published' and a.evidence_state in ('primary_document','corroborated') and t.slug=any(a.main_topics)
 order by a.source_published_at desc limit 12)q;
 if ids is not null then
 insert into public.news_topic_versions(topic_slug,version,summary_gu,developments,evidence_article_ids,fingerprints,change_reason)
 values(t.slug,coalesce(v.version,0)+1,dev->-1->>'summary',dev,ids,prints,case when v.id is null then 'initial_evidence' else 'material_evidence_change' end);n:=n+1;
 else changed:=false;end if;
 end if;
 insert into public.news_topic_reviews(topic_slug,changed,reason) values(t.slug,changed,case when changed then 'material_evidence_change' else 'no_new_material_evidence' end);
 end loop;
 return jsonb_build_object('versions_created',n);
end $$;

create or replace function news_internal.auto_publish_edition()
returns jsonb language plpgsql set search_path='' as $$
declare day date:=(now() at time zone 'Asia/Kolkata')::date; eid bigint; n integer:=0; topics jsonb;
begin
 perform pg_advisory_xact_lock(27102026);
 if (now() at time zone 'Asia/Kolkata')::time>=time '07:00' and exists(select 1 from public.news_articles a where status='draft' and analysis_status='review' and news_internal.auto_quality_ok(a)) then
 insert into public.news_editions(edition_date,title_gu,summary_gu,publish_at,status,published_at)
 values(day,'આજના મહત્વના વૈશ્વિક સમાચાર','સ્ત્રોત અને પુરાવા સાથે સરળ ગુજરાતી સમજ',(day::timestamp+time '07:00') at time zone 'Asia/Kolkata','published',now())
 on conflict(edition_date) do update set status='published' returning id into eid;
 update public.news_articles a set publication_mode='automatic',verification_status=case when evidence_state='corroborated' then 'cross_checked' else 'official' end,
 auto_checked_at=now(),status='published',published_at=now(),edition_id=eid
 where status='draft' and analysis_status='review' and news_internal.auto_quality_ok(a);
 get diagnostics n=row_count;end if;
 topics:=news_internal.refresh_topics();
 return jsonb_build_object('status',case when n>0 then 'published' else 'no_eligible_recent_news' end,'articles_published',n,'topics',topics);
end $$;

create or replace function public.samaj_search(p_query text default '',p_topic text default null,p_subtopic bigint default null,p_offset integer default 0,p_limit integer default 20)
returns jsonb language sql stable set search_path='' as $$
 with args as (select left(btrim(coalesce(p_query,'')),120) q), matched as (
 select a.* from public.news_articles a,args where a.status='published' and a.published_at<=now() and cardinality(a.main_topics)>0
 and (p_topic is null or p_topic=any(a.main_topics))
 and (p_subtopic is null or exists(select 1 from public.news_subtopic_articles m where m.article_id=a.id and m.subtopic_id=p_subtopic))
 and (args.q='' or to_tsvector('simple',coalesce(a.original_title,'')||' '||a.title_gu||' '||a.description_gu||' '||coalesce(a.source_excerpt,'')) @@ plainto_tsquery('simple',args.q)
 or position(lower(args.q) in lower(coalesce(a.original_title,'')||' '||a.title_gu||' '||array_to_string(a.tags,' ')||' '||coalesce(a.intelligence->>'entities','')))>0)
 ), page as (select id,title_gu,description_gu,main_topics,selection_outcome,importance_score,source_published_at,published_at,verification_status,evidence_state,original_url
 from matched order by source_published_at::date desc,importance_score desc,source_published_at desc,id desc limit least(greatest(p_limit,1),50) offset greatest(p_offset,0))
 select jsonb_build_object('articles',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),'total',(select count(*) from matched),
 'subtopics',coalesce((select jsonb_agg(to_jsonb(s)) from (select s.* from public.news_subtopics s,args where s.state='active' and (p_topic is null or s.topic_slug=p_topic)
 and (args.q='' or position(lower(args.q) in lower(s.name_gu||' '||replace(s.slug,'-',' ')))>0) order by s.updated_at desc limit 20)s),'[]'::jsonb));
$$;
revoke all on function public.samaj_search(text,text,bigint,integer,integer) from public;
grant execute on function public.samaj_search(text,text,bigint,integer,integer) to anon,authenticated,service_role;
revoke all on function news_internal.evidence_ok(public.news_articles),news_internal.refresh_topics(),news_internal.record_article_change() from public,anon,authenticated;
grant execute on function news_internal.evidence_ok(public.news_articles),news_internal.refresh_topics(),news_internal.record_article_change() to service_role;
-- Existing RPC grants are retained by CREATE OR REPLACE.

create or replace function public.samaj_article_history(p_article bigint)
returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(h)),'[]'::jsonb) from (
 select a.id,a.title_gu,a.description_gu,a.main_topics,a.selection_outcome,a.importance_score,a.source_published_at,a.published_at,a.verification_status,a.evidence_state,a.original_url
 from public.news_articles a join public.news_articles base on base.id=p_article
 where a.status='published' and base.status='published' and a.id<>base.id
 and a.source_published_at<base.source_published_at and cardinality(a.main_topics)>0
 and (a.intelligence->'entities' ?| array(select jsonb_array_elements_text(coalesce(base.intelligence->'entities','[]'::jsonb)))
 or exists(select 1 from public.news_subtopic_articles x join public.news_subtopic_articles y on y.subtopic_id=x.subtopic_id where x.article_id=a.id and y.article_id=base.id))
 order by a.source_published_at desc limit 12)h;
$$;
revoke all on function public.samaj_article_history(bigint) from public;
grant execute on function public.samaj_article_history(bigint) to anon,authenticated,service_role;

create or replace function news_internal.guard_evidence_edit()
returns trigger language plpgsql set search_path='' as $$
begin
 if exists(select 1 from public.news_articles where id=case when tg_op='DELETE' then old.article_id else new.article_id end and status='published') then
 raise exception 'Unpublish before changing evidence';end if;
 if tg_op='DELETE' then return old;end if;return new;
end $$;
revoke all on function news_internal.guard_evidence_edit() from public,anon,authenticated;
grant execute on function news_internal.guard_evidence_edit() to service_role;
create trigger news_evidence_immutable before insert or update or delete on public.news_claim_evidence for each row execute function news_internal.guard_evidence_edit();

-- Expanded accessible official feeds, verified as RSS before activation.
insert into public.news_sources(name,homepage_url,feed_url,default_category,source_kind,origin_group,owned_entities,allowed_hosts)
values
('European Central Bank','https://www.ecb.europa.eu/','https://www.ecb.europa.eu/rss/press.html','Finance','primary','ecb',array['ECB','European Central Bank','Governing Council'],array['www.ecb.europa.eu']),
('NVIDIA Newsroom','https://nvidianews.nvidia.com/','https://nvidianews.nvidia.com/releases.xml','AI & Tech','primary','nvidia',array['NVIDIA'],array['nvidianews.nvidia.com'])
on conflict(name) do nothing;
