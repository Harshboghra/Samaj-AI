-- A withdrawn/invalidated receipt must not count as current verified analysis health.
insert into public.news_precision_rollout_backup(kind,key,previous)
select 'function_health',p.proname,jsonb_build_object('definition',pg_get_functiondef(p.oid))
from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('samaj_refresh_status','samaj_pipeline_health');
CREATE OR REPLACE FUNCTION public.samaj_pipeline_health()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select jsonb_build_object('status',(select to_jsonb(s) from public.news_update_status s where id=1),
 'queue',(select jsonb_object_agg(queue_state,n) from(select queue_state,count(*) n from public.news_articles where status='draft' group by queue_state)q),
 'analysis_stale',coalesce((select max(r.created_at)<now()-interval '3 hours' from public.news_analysis_runs r join public.news_articles n on n.id=r.article_id where r.status='success' and n.quality_check->>'passed'='true' and n.quality_check->>'version'='gu-evidence-v3' and news_internal.evidence_ok(n)),true),
 'provider_limit',(select details from public.news_pipeline_alerts where code='provider_ai_limit' and active),
 'last_attempt',(select max(created_at) from public.news_processing_attempts),
 'attempts_today',(select count(*) from public.news_processing_attempts where created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC'),
 'neurons_reserved_today',(select coalesce(sum(coalesce(charged_neurons,reserved_neurons)),0) from public.news_processing_attempts where created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC'),
 'active_alerts',(select coalesce(jsonb_agg(to_jsonb(a)),'[]') from public.news_pipeline_alerts a where active),
 'failed_sources',(select coalesce(jsonb_agg(jsonb_build_object('name',name,'error',last_error,'last_success',last_success_at)),'[]') from public.news_sources where active and last_error is not null));
$function$
;
CREATE OR REPLACE FUNCTION public.samaj_refresh_status()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare c timestamptz; a timestamptz; p timestamptz; edition date; pending integer;held integer;oldest timestamptz;state text;msg text;limited boolean;
begin
 update public.news_pipeline_alerts set active=false,last_seen=now() where code='provider_ai_limit' and active and (details->>'until')::timestamptz<=now();
 select exists(select 1 from public.news_pipeline_alerts where code='provider_ai_limit' and active and (details->>'until')::timestamptz>now()) into limited;
 select max(completed_at) into c from public.news_ingest_runs where status in ('success','partial');
 select max(r.created_at) into a from public.news_analysis_runs r join public.news_articles n on n.id=r.article_id where r.status='success' and n.quality_check->>'passed'='true' and n.quality_check->>'version'='gu-evidence-v3' and news_internal.evidence_ok(n);
 select max(published_at) into p from public.news_articles where status='published';
 select max(edition_date) into edition from public.news_editions where status='published';
 select count(*),min(created_at) into pending,oldest from public.news_articles where status='draft' and queue_state in ('queued','retry','processing');
 select count(*) into held from public.news_articles where status='draft' and queue_state='held';
 state:=case when (now() at time zone 'Asia/Kolkata')::time<time '07:00' then 'preparing'
 when edition=(now() at time zone 'Asia/Kolkata')::date then 'published' else 'no_verified_edition' end;
 msg:=case state when 'published' then 'આજની ચકાસેલી આવૃત્તિ ઉપલબ્ધ છે. નવા યોગ્ય સમાચાર મળતાં અપડેટ થાય છે.'
 when 'preparing' then 'સવારની આવૃત્તિ માટે સમાચારની તપાસ ચાલી રહી છે. પ્રકાશનનો સમય સવારે ૭ વાગ્યે છે.'
 else 'આજની નવી ચકાસેલી આવૃત્તિ હજી ઉપલબ્ધ નથી. નીચેના લેખોની મૂળ પ્રકાશન તારીખ જુઓ; નવા પુરાવા મળતાં અપડેટ થશે.' end;
 if limited then msg:=msg||' નવા સમાચારની ચકાસણીમાં હાલ વિલંબ છે. છેલ્લી પ્રકાશન તારીખ જુઓ.';end if;
 insert into public.news_update_status values(1,now(),c,a,p,edition,case when c>now()-interval '90 minutes' then 'healthy' else 'stale' end,
 case when limited then 'quota_limited' when a>now()-interval '3 hours' then 'healthy' when pending>0 then 'stale' when held>0 then 'awaiting_evidence' else 'no_eligible_work' end,state,pending,held,oldest,msg)
 on conflict(id) do update set checked_at=excluded.checked_at,last_collection=excluded.last_collection,last_analysis=excluded.last_analysis,last_publication=excluded.last_publication,latest_edition=excluded.latest_edition,
 collection_state=excluded.collection_state,analysis_state=excluded.analysis_state,publication_state=excluded.publication_state,queue_pending=excluded.queue_pending,queue_held=excluded.queue_held,oldest_pending=excluded.oldest_pending,message_gu=excluded.message_gu;
 insert into public.news_pipeline_alerts(code,active,details) values
 ('collection_stale',coalesce(c<now()-interval '90 minutes',true),jsonb_build_object('last_success',c)),
 ('analysis_stale',pending>0 and coalesce(a<now()-interval '3 hours',true),jsonb_build_object('last_success',a,'pending',pending)),
 ('missed_daily_edition',state='no_verified_edition',jsonb_build_object('latest_edition',edition)),
 ('evidence_backlog',held>10,jsonb_build_object('held',held)),
 ('queue_age',coalesce(oldest<now()-interval '3 hours',false),jsonb_build_object('oldest',oldest))
 on conflict(code) do update set active=excluded.active,last_seen=now(),details=excluded.details;
 return (select to_jsonb(s) from public.news_update_status s where id=1);
end $function$;

select public.samaj_refresh_status();
