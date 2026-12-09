-- News-only, reversible operational fixes. Original publication guards stay unchanged.
create table public.news_precision_rollout_backup(kind text not null,key text not null,previous jsonb not null,primary key(kind,key));
alter table public.news_precision_rollout_backup enable row level security;
revoke all on public.news_precision_rollout_backup from public,anon,authenticated;
grant all on public.news_precision_rollout_backup to service_role;
insert into public.news_precision_rollout_backup
select 'function',p.oid::regprocedure::text,jsonb_build_object('definition',pg_get_functiondef(p.oid)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in ('samaj_reserve_analysis_v2','samaj_finish_analysis','samaj_claim_articles');
insert into public.news_precision_rollout_backup
select 'article',a.id::text,to_jsonb(a) from public.news_articles a join public.news_sources s on s.id=a.source_id
where a.status='draft' and s.origin_group='guardian' and a.queue_state in ('queued','held','retry','failed');
-- Current published terms explicitly require permission for AI processing. No data is deleted.
-- This also records the immediate operational pause already made during the audit.
update public.news_sources set active=false,provenance_note='Paused 2026-11-08: Guardian terms prohibit AI processing without written permission. Historical data retained; do not reactivate until authorized. https://www.theguardian.com/help/terms-of-service'
where origin_group='guardian';
update public.news_articles a set analysis_status='rejected',queue_state='archived',queue_reason='source_permission_required',analysis_lease=null,lease_until=null
from public.news_sources s where a.source_id=s.id and s.origin_group='guardian' and a.status='draft' and a.queue_state in ('queued','held','retry','failed');
CREATE OR REPLACE FUNCTION public.samaj_reserve_analysis_v2(p_article bigint, p_lease uuid, p_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare spent integer; running integer; daily integer; a public.news_articles; tries integer; reset_at timestamptz; blocked_until timestamptz;
begin
 perform pg_advisory_xact_lock(21112026);
 select (details->>'until')::timestamptz into blocked_until from public.news_pipeline_alerts where code='provider_ai_limit' and active;
 if blocked_until>now() then return jsonb_build_object('reserved',false,'reason','quota_exhausted','next_at',blocked_until);end if;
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
 update public.news_articles set analysis_attempts=tries+1,analysis_input_hash=p_hash,analysis_revision='production-v1.4' where id=p_article and analysis_lease=p_lease;
 return jsonb_build_object('reserved',true,'attempts',tries+1);
end $function$
;
-- Keep actual implementation identity in operational success receipts.
do $revision$ declare definition text;begin
 select pg_get_functiondef('public.samaj_finish_analysis(bigint,uuid,jsonb)'::regprocedure) into definition;
 definition:=replace(definition,'''gu-evidence-v3 / production-v1.2 passed''','''gu-evidence-v3 / ''||coalesce(p_result->''quality''->>''implementation'',''unknown'')||'' passed''');
 execute definition;
end $revision$;
select public.samaj_refresh_status();

-- All seven feeds returned parseable non-empty RSS/Atom in SOURCE-PROBES-2026-11-08.json.
insert into public.news_sources(name,homepage_url,feed_url,default_category,source_kind,origin_group,owned_entities,allowed_hosts,coverage,provenance_note,source_timezone,poll_minutes,active,independence_confirmed)
select 'UK HM Treasury','https://www.gov.uk/','https://www.gov.uk/government/organisations/hm-treasury.atom','Finance','primary','uk-government',array['HM Treasury','Treasury']::text[],array['www.gov.uk']::text[],array['economy-finance','countries-trade']::text[],'Official attributed institutional statements only; OGL-3.0; original source links and changed/translated-summary notice retained. Tested 2026-11-08. Same government departments are one origin, not independent corroboration.','UTC',30,true,false where not exists(select 1 from public.news_sources where feed_url='https://www.gov.uk/government/organisations/hm-treasury.atom');
insert into public.news_sources(name,homepage_url,feed_url,default_category,source_kind,origin_group,owned_entities,allowed_hosts,coverage,provenance_note,source_timezone,poll_minutes,active,independence_confirmed)
select 'UK Department for Education','https://www.gov.uk/','https://www.gov.uk/government/organisations/department-for-education.atom','Future & Jobs','primary','uk-government',array['Department for Education']::text[],array['www.gov.uk']::text[],array['education-skills','companies-jobs']::text[],'Official attributed institutional statements only; OGL-3.0; original source links and changed/translated-summary notice retained. Tested 2026-11-08. Same government departments are one origin, not independent corroboration.','UTC',30,true,false where not exists(select 1 from public.news_sources where feed_url='https://www.gov.uk/government/organisations/department-for-education.atom');
insert into public.news_sources(name,homepage_url,feed_url,default_category,source_kind,origin_group,owned_entities,allowed_hosts,coverage,provenance_note,source_timezone,poll_minutes,active,independence_confirmed)
select 'UK Foreign Commonwealth and Development Office','https://www.gov.uk/','https://www.gov.uk/search/news-and-communications.atom?organisations%5B%5D=foreign-commonwealth-development-office','Global','primary','uk-government',array['Foreign Commonwealth and Development Office','UK']::text[],array['www.gov.uk']::text[],array['countries-trade']::text[],'Official attributed institutional statements only; OGL-3.0; original source links and changed/translated-summary notice retained. Tested 2026-11-08. Same government departments are one origin, not independent corroboration.','UTC',30,true,false where not exists(select 1 from public.news_sources where feed_url='https://www.gov.uk/search/news-and-communications.atom?organisations%5B%5D=foreign-commonwealth-development-office');
insert into public.news_sources(name,homepage_url,feed_url,default_category,source_kind,origin_group,owned_entities,allowed_hosts,coverage,provenance_note,source_timezone,poll_minutes,active,independence_confirmed)
select 'UK Department for Business and Trade','https://www.gov.uk/','https://www.gov.uk/government/organisations/department-for-business-and-trade.atom','Global','primary','uk-government',array['Department for Business and Trade']::text[],array['www.gov.uk']::text[],array['countries-trade','companies-jobs']::text[],'Official attributed institutional statements only; OGL-3.0; original source links and changed/translated-summary notice retained. Tested 2026-11-08. Same government departments are one origin, not independent corroboration.','UTC',30,true,false where not exists(select 1 from public.news_sources where feed_url='https://www.gov.uk/government/organisations/department-for-business-and-trade.atom');
insert into public.news_sources(name,homepage_url,feed_url,default_category,source_kind,origin_group,owned_entities,allowed_hosts,coverage,provenance_note,source_timezone,poll_minutes,active,independence_confirmed)
select 'UK Department for Energy Security and Net Zero','https://www.gov.uk/','https://www.gov.uk/government/organisations/department-for-energy-security-and-net-zero.atom','Finance','primary','uk-government',array['Department for Energy Security and Net Zero']::text[],array['www.gov.uk']::text[],array['commodities','countries-trade']::text[],'Official attributed institutional statements only; OGL-3.0; original source links and changed/translated-summary notice retained. Tested 2026-11-08. Same government departments are one origin, not independent corroboration.','UTC',30,true,false where not exists(select 1 from public.news_sources where feed_url='https://www.gov.uk/government/organisations/department-for-energy-security-and-net-zero.atom');
insert into public.news_sources(name,homepage_url,feed_url,default_category,source_kind,origin_group,owned_entities,allowed_hosts,coverage,provenance_note,source_timezone,poll_minutes,active,independence_confirmed)
select 'European Commission Press Corner','https://ec.europa.eu/','https://ec.europa.eu/commission/presscorner/api/rss?language=en','Global','primary','eu-commission',array['European Commission','Commission']::text[],array['ec.europa.eu']::text[],array['countries-trade','economy-finance','ai-technology']::text[],'Official attributed institutional statements only; CC-BY-4.0; original source links and changed/translated-summary notice retained. Tested 2026-11-08. Same government departments are one origin, not independent corroboration.','UTC',30,true,false where not exists(select 1 from public.news_sources where feed_url='https://ec.europa.eu/commission/presscorner/api/rss?language=en');
insert into public.news_sources(name,homepage_url,feed_url,default_category,source_kind,origin_group,owned_entities,allowed_hosts,coverage,provenance_note,source_timezone,poll_minutes,active,independence_confirmed)
select 'White House Presidential Actions','https://www.whitehouse.gov/','https://www.whitehouse.gov/presidential-actions/feed/','Global','primary','us-white-house',array['White House','President']::text[],array['www.whitehouse.gov']::text[],array['countries-trade','economy-finance','commodities']::text[],'Official attributed institutional statements only; US federal government text; original source links and changed/translated-summary notice retained. Tested 2026-11-08. Same government departments are one origin, not independent corroboration.','UTC',30,true,false where not exists(select 1 from public.news_sources where feed_url='https://www.whitehouse.gov/presidential-actions/feed/');
