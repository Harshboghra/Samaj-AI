-- Freshness is independent of the current blocking reason.
create or replace function public.samaj_pipeline_health() returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('status',(select to_jsonb(s) from public.news_update_status s where id=1),
 'queue',(select jsonb_object_agg(queue_state,n) from(select queue_state,count(*) n from public.news_articles where status='draft' group by queue_state)q),
 'analysis_stale',coalesce((select max(created_at)<now()-interval '3 hours' from public.news_analysis_runs where status='success'),true),
 'provider_limit',(select details from public.news_pipeline_alerts where code='provider_ai_limit' and active),
 'last_attempt',(select max(created_at) from public.news_processing_attempts),
 'attempts_today',(select count(*) from public.news_processing_attempts where created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC'),
 'neurons_reserved_today',(select coalesce(sum(coalesce(charged_neurons,reserved_neurons)),0) from public.news_processing_attempts where created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC'),
 'active_alerts',(select coalesce(jsonb_agg(to_jsonb(a)),'[]') from public.news_pipeline_alerts a where active),
 'failed_sources',(select coalesce(jsonb_agg(jsonb_build_object('name',name,'error',last_error,'last_success',last_success_at)),'[]') from public.news_sources where active and last_error is not null));
$$;
