-- Run immediately after bootstrap in the isolated database.
\set ON_ERROR_STOP on
begin;
do $$
declare
  job record;
  queued_before bigint;
begin
  if (select count(*) from public.news_topics) <> 6 or exists(select 1 from public.news_articles) then
    raise exception 'Expected six topics and an empty fresh installation';
  end if;
  if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
            where n.nspname='public' and c.relkind='r' and left(c.relname,5)='news_' and not c.relrowsecurity) then
    raise exception 'Found a news table without RLS';
  end if;
  if has_table_privilege('anon','public.news_ingest_auth','select')
     or has_function_privilege('authenticated','public.samaj_claim_articles(bigint)','execute') then
    raise exception 'Private ingestion access is not restricted';
  end if;
  if exists (
    select 1 from (values ('anon'),('authenticated')) r(role_name)
    where has_column_privilege(r.role_name,'public.news_articles','review_notes','select')
       or has_column_privilege(r.role_name,'public.news_articles','reviewer_name','select')
       or has_column_privilege(r.role_name,'public.news_articles','analysis_notes','select')
       or has_column_privilege(r.role_name,'public.news_articles','quality_check','select')
       or has_column_privilege(r.role_name,'public.news_sources','last_error','select')
       or not has_column_privilege(r.role_name,'public.news_articles','title_gu','select')
  ) then raise exception 'Unexpected public news column privileges'; end if;
  insert into public.news_ingest_runs(status,completed_at) values ('idle',now());
  if (public.samaj_refresh_status()->>'last_collection') is not null then
    raise exception 'An idle run cannot refresh the collection timestamp';
  end if;
  -- Definer RPCs are intentional editor entrypoints, not public grants.
  if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname like 'news_admin_%'
      and (has_function_privilege('anon',p.oid,'execute') or not p.prosecdef
        or not coalesce('search_path=""'=any(p.proconfig),false))) then
    raise exception 'Editor RPC configuration is unsafe';
  end if;
  if has_table_privilege('authenticated','public.news_admin_members','insert,update,delete')
     or has_column_privilege('authenticated','public.news_admin_access_requests','status','insert')
     or has_column_privilege('authenticated','public.news_admin_access_requests','reviewed_at','insert') then
    raise exception 'Editor membership or access request approval is exposed';
  end if;
  if has_table_privilege('anon','public.news_developing_stories','insert')
     or has_table_privilege('authenticated','public.news_story_members','update')
     or not has_function_privilege('anon','public.samaj_developing_stories(bigint)','execute')
     or has_function_privilege('anon','public.samaj_story_candidates(bigint,integer)','execute')
     or has_function_privilege('authenticated','public.samaj_story_candidates(bigint,integer)','execute')
     or not has_function_privilege('service_role','public.samaj_story_candidates(bigint,integer)','execute') then
    raise exception 'Developing story privileges are incorrect';
  end if;
  if has_table_privilege('anon','public.news_future_events','insert')
     or has_table_privilege('authenticated','public.news_future_events','update')
     or not has_function_privilege('anon','public.samaj_future_watch()','execute') then
    raise exception 'Future Watch privileges are incorrect';
  end if;
  if exists (
    select * from (values
      ('samaj-news-collect-0545-ist','2,17,32,47 * * * *'),
      ('samaj-gujarati-ai-drafts','*/10 * * * *'),
      ('samaj-edition-0700-ist','30 1 * * *'),
      ('samaj-auto-publish-every-hour','5,15,25,35,45,55 * * * *'),
      ('samaj-operational-status','*/5 * * * *')
    ) expected except select jobname::text,schedule from cron.job where not active
  ) then raise exception 'Missing or active Samaj job, or incorrect schedule'; end if;
  if exists(select 1 from vault.secrets where name='samaj_news_project_url') then
    raise exception 'Check the empty Vault origin before configuring any endpoint';
  end if;
  select count(*) into queued_before from net.http_request_queue;
  for job in select command from cron.job where jobname in ('samaj-news-collect-0545-ist','samaj-gujarati-ai-drafts')
  loop execute job.command; end loop;
  if (select count(*) from net.http_request_queue) <> queued_before then
    raise exception 'An HTTP request was queued without an operator origin';
  end if;
end $$;
set local role anon;
select count(*) as public_topics from public.news_topics;
select count(*) as public_articles from public.news_articles;
select public.samaj_search('') is not null as public_search;
select public.samaj_developing_stories(0)='[]'::jsonb as empty_story;
select public.samaj_future_watch()='[]'::jsonb as empty_future_watch;
reset role;
select public.samaj_publish_ready();
rollback;
