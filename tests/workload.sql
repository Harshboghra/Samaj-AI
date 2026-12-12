-- Deterministic disposable workload. No provider, publication RPC or existing
-- customer data. Every synthetic record follows the real publication trigger.
begin;
do $$
begin
 if current_setting('samaj.test_environment',true) is distinct from 'disposable-browser'
   or (select count(*) from public.news_articles)<>2
   or exists(select from public.news_articles where original_url not like 'https://fixture.invalid/document/%')
   or exists(select from cron.job where jobname like 'samaj-%' and active)
   or exists(select from vault.secrets where name='samaj_news_project_url') then
  raise exception 'Workload needs isolated browser fixtures';
 end if;
end $$;
with examples as (
 select n,'Fixture Lab lists synthetic training exercise '||n||' for the local test catalogue.' as passage,
 'સ્થાનિક પરીક્ષણ માટે તાલીમની કવાયત ક્રમાંક '||n||' દર્શાવી છે. આ વાસ્તવિક સમાચાર નથી.' as summary
 from generate_series(1,600) n
), entries as (
 insert into public.news_articles(source_id,original_url,original_title,category,title_gu,
  description_gu,overview_gu,why_gu,human_impact_gu,outlook_gu,source_excerpt,
  source_published_at,main_topics,selection_outcome,content_fingerprint,event_key,
  evidence_state,intelligence,quality_check,analysis_status,analyzed_at)
 select s.id,'https://fixture.invalid/load/'||n,'Fixture Lab training exercise '||n,'AI & Tech',
  'પરીક્ષણ માટેની તાલીમ કવાયત '||n,summary,summary,summary,summary,summary,passage,
  now()-n*interval '1 minute',array['education-skills'],'useful','fixture-load-'||n,'fixture-load-event-'||n,
  'primary_document',jsonb_build_object('claims',jsonb_build_array(jsonb_build_object(
   'text',passage,'kind','attributed_report')),'conflict',false,'change','new_fact',
   'entities',jsonb_build_array('Fixture Lab'),'selection','useful'),
  '{"version":"gu-evidence-v3","passed":true,"grounded":true,"gujaratiAccurate":true,"conditionalImpacts":true}',
  'review',now() from examples cross join public.news_sources s where s.name='Fixture Lab'
 returning id,original_url,source_excerpt
)
insert into public.news_claim_evidence(article_id,source_article_id,claim_index,claim_text,claim_kind,quote,
 evidence_url,publisher,origin_group,source_type)
 select id,id,0,source_excerpt,'attributed_report',source_excerpt,original_url,'Fixture Lab','fixture-lab','primary' from entries;
update public.news_articles set status='published',publication_mode='automatic',verification_status='official',
 auto_checked_at=now(),published_at=now() where original_url like 'https://fixture.invalid/load/%';
analyze public.news_articles;
commit;
