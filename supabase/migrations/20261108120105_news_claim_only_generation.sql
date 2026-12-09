-- News-only correction: select grounded claims before writing prose.
-- Keep daily spending and every attempt receipt; no publication guard changes.
insert into public.news_precision_rollout_backup(kind,key,previous)
select 'function_v15','samaj_reserve_analysis_v2',jsonb_build_object('definition',pg_get_functiondef('public.samaj_reserve_analysis_v2(bigint,uuid,text)'::regprocedure));
do $revision$ declare definition text;begin
 select pg_get_functiondef('public.samaj_reserve_analysis_v2(bigint,uuid,text)'::regprocedure) into definition;
 execute replace(definition,'production-v1.4','production-v1.5');
end $revision$;
insert into public.news_precision_rollout_backup(kind,key,previous)
select 'article_v15',a.id::text,to_jsonb(a) from public.news_articles a join public.news_sources s on s.id=a.source_id
where a.status='draft' and s.active and s.source_kind='primary' and a.duplicate_of is null
and a.selection_outcome in ('major','useful') and greatest(a.source_published_at,a.source_updated_at) between now()-interval '36 hours' and now()
and a.queue_state in ('retry','failed','held') and a.analysis_notes ~ '(unsupported_quantity|invalid_gujarati|unqualified_prediction|quality_rejected)';
-- One new bounded generation cycle for eligible documents affected by the corrected writer.
update public.news_articles a set analysis_attempts=0,analysis_status='pending',queue_state='retry',queue_reason='claim_only_writer_v15',next_analysis_at=now()
from public.news_precision_rollout_backup b where b.kind='article_v15' and b.key=a.id::text and a.status='draft';
select public.samaj_refresh_status();
