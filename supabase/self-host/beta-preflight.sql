-- Read-only preflight for the baseline, before applying the release migrations.
-- Run only on the intended existing Samaj database. Does not access article rows,
-- secrets, other apps' data, job commands, or modify the database.
-- Every boolean in the final report must be true; a true report is necessary,
-- not sufficient, for deployment. Do not run the fresh bootstrap on this database.
with required_columns(table_name,column_name) as (
 values
 ('news_articles','id'),('news_articles','title_gu'),('news_articles','description_gu'),
 ('news_articles','status'),('news_articles','published_at'),('news_articles','source_published_at'),
 ('news_articles','evidence_state'),('news_articles','main_topics'),('news_articles','duplicate_of'),
 ('news_articles','intelligence'),('news_articles','source_id'),('news_articles','quality_check'),
 ('news_articles','analysis_status'),('news_articles','analyzed_at'),('news_articles','auto_checked_at'),
 ('news_articles','source_excerpt'),('news_articles','reviewed_at'),('news_articles','supply_chain_analysis'),
 ('news_sources','name'),('news_sources','active'),('news_sources','homepage_url'),
 ('news_sources','origin_group'),('news_sources','allowed_hosts'),('news_sources','source_kind'),
 ('news_sources','independence_confirmed'),('news_sources','owned_entities'),
 ('news_articles','event_key'),('news_articles','content_fingerprint'),
 ('news_claim_evidence','article_id'),('news_claim_evidence','claim_index'),('news_claim_evidence','source_article_id'),
 ('news_claim_evidence','claim_text'),('news_claim_evidence','claim_kind'),('news_claim_evidence','quote'),
 ('news_claim_evidence','evidence_url'),('news_claim_evidence','publisher'),('news_claim_evidence','source_type'),
 ('news_claim_evidence','origin_group'),('news_claim_evidence','checked_at')
)
select
 not exists(select 1 from required_columns r where not exists(
  select 1 from information_schema.columns c where c.table_schema='public'
  and c.table_name=r.table_name and c.column_name=r.column_name)) as required_columns_present,
 exists(select 1 from pg_constraint c where c.conrelid=to_regclass('public.news_claim_evidence')
  and c.contype in ('u','p') and pg_get_constraintdef(c.oid)='UNIQUE (article_id, claim_index, source_article_id)') as evidence_key_present,
 to_regprocedure('news_internal.evidence_ok(public.news_articles)') is not null as evidence_function_present,
 coalesce(has_schema_privilege('service_role',to_regnamespace('news_internal'),'usage'),false) as service_schema_usage,
 coalesce(has_function_privilege('service_role',to_regprocedure('news_internal.evidence_ok(public.news_articles)'),'execute'),false) as service_evidence_execute,
 coalesce(has_table_privilege('service_role',to_regclass('public.news_claim_evidence'),'select'),false) as service_evidence_read,
 not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
   where n.nspname='public' and c.relname in ('news_developing_stories','news_story_members','news_future_events')) as no_beta_table_conflict,
 to_regprocedure('public.samaj_developing_stories(bigint)') is null
 and to_regprocedure('public.samaj_story_candidates(bigint,integer)') is null
 and to_regprocedure('public.samaj_future_watch()') is null as no_beta_rpc_conflict,
 to_regprocedure('public.samaj_search(text,text,bigint,integer,integer)') is not null
 and exists(select 1 from pg_constraint c where c.conrelid=to_regclass('public.news_ingest_runs')
   and c.contype='c' and c.conname='news_ingest_runs_status_check')
 and to_regprocedure('news_internal.invalidate_edited_draft()') is null as release_dependencies,
 (select count(*)=4 and bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid=c.relnamespace
   where n.nspname='public' and c.relname in ('news_articles','news_claim_evidence','news_sources','news_ingest_runs')) as base_rls_enabled;
