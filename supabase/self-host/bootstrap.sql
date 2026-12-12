-- Fresh, dedicated Supabase database only. psql resolves includes relative to this file.
\set ON_ERROR_STOP on
begin;
select pg_advisory_xact_lock(hashtext('samaj-fresh-bootstrap'));
do $$
begin
  if exists (select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
             where n.nspname='public' and left(c.relname,5)='news_') then
    raise exception 'Bootstrap needs a fresh database without Samaj tables';
  end if;
end $$;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists supabase_vault with schema vault;
create extension if not exists pg_cron;
create extension if not exists pg_net;

\ir ../migrations/20261019_samaj_news_public_read_v1.sql
\ir ../migrations/20261019_samaj_news_rss_staging_v1.sql
\ir ../migrations/20261019_samaj_news_ingest_schedule.sql
\ir ../migrations/20261020_news_analysis_review_queue.sql
\ir ../migrations/20261020_samaj_phase5_editorial_gate.sql
\ir ../migrations/20261020_samaj_daily_editorial_publish.sql
\ir ../migrations/20261020_samaj_publisher_unambiguous_edition_id.sql
\ir ../migrations/20261020_samaj_public_read_no_private_function.sql
\ir ../migrations/20261021_admin_rpcs.sql
\ir ../migrations/20261022_admin_review_priority_evidence_read.sql
\ir ../migrations/20261022_news_independent_evidence_guard.sql
\ir ../migrations/20261022_admin_self_service_access_request.sql
\ir ../migrations/20261022_rss_source_excerpt_grounding.sql
\ir ../migrations/20261022_hourly_gujarati_ai_batch.sql
\ir ../migrations/20261022_supply_chain_intelligence.sql
\ir ../migrations/20261022_chain_quality_retract_and_editor_control.sql
\ir ../migrations/20261027123859_automatic_quality_pipeline.sql
\ir ../migrations/20261027124915_align_analysis_after_daily_ingest.sql
-- The v1.1 migration replaces a policy that had a different name on the legacy host.
alter policy news_articles_public_editorial on public.news_articles rename to news_articles_public_sourced;
\ir ../migrations/20261029081720_news_intelligence_v11.sql
\ir ../migrations/20261029083439_news_intelligence_schedule.sql
\ir ../migrations/20261030104339_news_intelligence_operations.sql
\ir ../migrations/20261030105804_news_intelligence_search_history.sql
\ir ../migrations/20261102154614_news_production_reliability.sql
\ir ../migrations/20261102155721_news_verified_source_catalog.sql
\ir ../migrations/20261102155723_news_bounded_schedule.sql
\ir ../migrations/20261103022219_news_evidence_efficiency.sql
\ir ../migrations/20261103022945_news_quota_circuit.sql
\ir ../migrations/20261103023630_news_terminal_state_consistency.sql
\ir ../migrations/20261103072702_news_analysis_freshness_metric.sql
\ir ../migrations/20261108054519_news_evidence_precision.sql
\ir ../migrations/20261108120105_news_claim_only_generation.sql
\ir ../migrations/20261108121005_news_validated_analysis_health.sql
-- CI can rehearse an upgrade from the pre-beta schema instead of a fresh beta.
\if :{?SAMAJ_BASELINE_ONLY}
\echo Building baseline without additive beta migrations for isolated rehearsal
\else
\ir ../migrations/20261209072300_news_developing_stories.sql
\ir ../migrations/20261209072400_news_future_watch.sql
\ir ../migrations/20261209140000_news_independent_evidence.sql
\ir ../migrations/20261212075436_news_public_columns.sql
\endif

-- Restore the intended UTC publication checks in a fresh installation.
-- The historical schedule migrations assumed these jobs had been provisioned separately.
select cron.schedule('samaj-edition-0700-ist', '30 1 * * *', 'select public.samaj_publish_ready();');
select cron.schedule('samaj-auto-publish-every-hour', '5,15,25,35,45,55 * * * *', 'select public.samaj_publish_ready();');

-- Operators enable their Samaj jobs after configuring their own secrets and origin.
select cron.alter_job(jobid, active := false) from cron.job
where jobname in ('samaj-news-collect-0545-ist','samaj-gujarati-ai-drafts',
                  'samaj-edition-0700-ist','samaj-auto-publish-every-hour','samaj-operational-status');
commit;
