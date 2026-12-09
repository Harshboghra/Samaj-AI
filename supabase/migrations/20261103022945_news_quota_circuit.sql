-- Provider quota is account-wide. Local estimates never override an observed quota error.
create function public.samaj_note_provider_limit(p_reason text) returns void language plpgsql set search_path='' as $$
begin
 if p_reason !~* '(3036|4006|daily.*(allocation|limit))' then raise exception 'not_a_provider_quota_error';end if;
 insert into public.news_pipeline_alerts(code,active,details) values('provider_ai_limit',true,
 jsonb_build_object('until',(date_trunc('day',now() at time zone 'UTC')+interval '1 day 5 minutes') at time zone 'UTC','reason',left(p_reason,350)))
 on conflict(code) do update set active=true,last_seen=now(),details=excluded.details;
end $$;
revoke all on function public.samaj_note_provider_limit(text) from public,anon,authenticated;
grant execute on function public.samaj_note_provider_limit(text) to service_role;

create or replace function public.samaj_reserve_analysis_v2(p_article bigint,p_lease uuid,p_hash text) returns jsonb language plpgsql set search_path='' as $$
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
 update public.news_articles set analysis_attempts=tries+1,analysis_input_hash=p_hash,analysis_revision='production-v1.3' where id=p_article and analysis_lease=p_lease;
 return jsonb_build_object('reserved',true,'attempts',tries+1);
end $$;
create or replace function public.samaj_refresh_status() returns jsonb language plpgsql set search_path='' as $$
declare c timestamptz; a timestamptz; p timestamptz; edition date; pending integer;held integer;oldest timestamptz;state text;msg text;limited boolean;
begin
 update public.news_pipeline_alerts set active=false,last_seen=now() where code='provider_ai_limit' and active and (details->>'until')::timestamptz<=now();
 select exists(select 1 from public.news_pipeline_alerts where code='provider_ai_limit' and active and (details->>'until')::timestamptz>now()) into limited;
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
end $$;
create or replace function public.samaj_pipeline_health() returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('status',(select to_jsonb(s) from public.news_update_status s where id=1),
 'queue',(select jsonb_object_agg(queue_state,n) from(select queue_state,count(*) n from public.news_articles where status='draft' group by queue_state)q),
 'analysis_stale',(select analysis_state='stale' from public.news_update_status where id=1),
 'provider_limit',(select details from public.news_pipeline_alerts where code='provider_ai_limit' and active),
 'last_attempt',(select max(created_at) from public.news_processing_attempts),
 'attempts_today',(select count(*) from public.news_processing_attempts where created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC'),
 'neurons_reserved_today',(select coalesce(sum(coalesce(charged_neurons,reserved_neurons)),0) from public.news_processing_attempts where created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC'),
 'active_alerts',(select coalesce(jsonb_agg(to_jsonb(a)),'[]') from public.news_pipeline_alerts a where active),
 'failed_sources',(select coalesce(jsonb_agg(jsonb_build_object('name',name,'error',last_error,'last_success',last_success_at)),'[]') from public.news_sources where active and last_error is not null));
$$;
-- Restore the circuit from the real error already recorded before deployment.
select public.samaj_note_provider_limit(notes) from public.news_analysis_runs
where created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC'
and notes ~* '(3036|4006|daily.*(allocation|limit))' order by created_at desc limit 1;
select public.samaj_refresh_status();
