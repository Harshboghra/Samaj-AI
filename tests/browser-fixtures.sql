-- Two authored documents for an isolated browser test. All names and URLs are fixtures.
-- The caller must explicitly identify its disposable stack before this can write.
do $fixtures$
declare
  publisher_id bigint;
  article bigint;
  anchor bigint;
  event_day date := (now() at time zone 'Asia/Kolkata')::date + 3;
  first_quote text;
  second_quote text := 'Fixture Lab lists training materials in the test course catalogue.';
  summary_gu text := 'આ સ્થાનિક પરીક્ષણ માટે લખાયેલી તાલીમ અંગેની નમૂના નોંધ છે. વાસ્તવિક દુનિયા વિશે અહીં કોઈ દાવો નથી.';
  document_url text;
begin
  if current_setting('samaj.test_environment',true) is distinct from 'disposable-browser'
      or exists(select 1 from public.news_articles)
      or exists(select 1 from cron.job where jobname like 'samaj-%' and active)
      or exists(select 1 from vault.secrets where name='samaj_news_project_url') then
    raise exception 'Browser fixtures require the empty isolated test database';
  end if;
  insert into public.news_sources(name,homepage_url,source_kind,origin_group,allowed_hosts,owned_entities)
    values('Fixture Lab','https://fixture.invalid','primary','fixture-lab',array['fixture.invalid'],array['Fixture Lab'])
    returning id into publisher_id;
  for i in 1..2 loop
    document_url := 'https://fixture.invalid/document/'||i;
    first_quote := case when i=1 then 'Fixture Lab publishes a test course outline for the training session.'
      else 'Fixture Lab schedules the test training session for '||event_day::text||'.' end;
    insert into public.news_articles(source_id,original_url,original_title,category,title_gu,description_gu,
        overview_gu,why_gu,human_impact_gu,outlook_gu,source_excerpt,source_published_at,main_topics,
        selection_outcome,content_fingerprint,event_key,evidence_state,intelligence,quality_check,analysis_status,analyzed_at)
      values(publisher_id,document_url,'Fixture Lab training document '||i,'AI & Tech',
        case when i=1 then 'પરીક્ષણ માટેનો તાલીમ અભ્યાસક્રમ' else 'પરીક્ષણ માટેની તાલીમની નવી તારીખ' end,
        summary_gu,summary_gu,summary_gu,summary_gu,summary_gu,first_quote||' '||second_quote,
        now()-(5-i)*interval '1 minute',array['ai-technology'],'major','test-browser-document-'||i,
        'test-browser-event-'||i,'primary_document',
        jsonb_build_object('conflict',false,'change','new_fact','selection','major','claims',jsonb_build_array(
          jsonb_build_object('kind','attributed_report','text',first_quote),
          jsonb_build_object('kind','attributed_report','text',second_quote)),
          'entities',jsonb_build_array('Fixture Lab','training'),
          'relationships',jsonb_build_array(jsonb_build_object('kind','hypothesis','from','Fixture Lab','to','training',
            'explanation','નમૂનાની સંભવિત અસર હજી અનિશ્ચિત છે.','claims',jsonb_build_array(0,1)))),
        '{"version":"gu-evidence-v3","passed":true,"grounded":true,"gujaratiAccurate":true,"conditionalImpacts":true}',
        'review',now()) returning id into article;
    insert into public.news_claim_evidence(article_id,source_article_id,claim_index,claim_text,claim_kind,quote,evidence_url,publisher,origin_group,source_type)
      select article,article,idx,quote,'attributed_report',quote,document_url,'Fixture Lab','fixture-lab','primary'
      from (values(0,first_quote),(1,second_quote)) as evidence(idx,quote);
    -- Exercise the actual quality trigger and RLS. The receipt belongs only to these test documents.
    update public.news_articles set status='published',publication_mode='automatic',verification_status='official',
      auto_checked_at=now(),published_at=now() where id=article;
    perform news_internal.refresh_topics();
    if i=1 then
      anchor:=article;
      update public.news_topic_versions set created_at=now()-interval '2 minutes' where topic_slug='ai-technology' and version=1;
    end if;
  end loop;
  insert into public.news_developing_stories(anchor_article_id,anchor_claim_index,anchor_source_article_id,state)
    values(anchor,0,anchor,'published');
  insert into public.news_story_members(anchor_article_id,article_id,claim_index,source_article_id,relation_kind)
    values(anchor,article,0,article,'follow_up');
  insert into public.news_future_events(article_id,claim_index,source_article_id,event_date,state)
    values(article,0,article,event_day,'published');
end
$fixtures$;
