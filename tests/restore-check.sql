-- A fresh, isolated restore target only. Fail on missing permissions and on
-- extra permissions. Exercise all three curated evidence dependencies.
\set ON_ERROR_STOP on
begin;
do $$
declare
  ref record;
  anchor_id bigint;
  lease uuid := gen_random_uuid();
  dependency text;
  blocked int := 0;
begin
  if current_database() <> 'samaj_restore_check' or
     (select count(*) from public.news_articles)<>2 or
     (select count(*) from public.news_claim_evidence)<>4 or
     (select count(*) from auth.users)<2 or
     (select count(*) from auth.identities)<2 then
    raise exception 'Unexpected restore fixture';
  end if;
  if exists(select from pg_class c join pg_namespace n on c.relnamespace=n.oid
    where n.nspname='public' and left(c.relname,5)='news_' and c.relkind='r' and not c.relrowsecurity)
    or has_table_privilege('anon','public.news_ingest_auth','SELECT')
    or has_column_privilege('authenticated','public.news_articles','review_notes','SELECT')
    or has_function_privilege('anon','public.news_admin_queue()','EXECUTE')
    or has_function_privilege('authenticated','public.samaj_story_candidates(bigint,integer)','EXECUTE')
    or not has_function_privilege('service_role','public.samaj_story_candidates(bigint,integer)','EXECUTE')
    or not exists(select from pg_trigger where tgname='news_invalidate_edited_draft' and tgenabled='O')
    then raise exception 'Restore privilege or trigger mismatch'; end if;
  for ref in select conrelid::regclass as referencing_table from pg_constraint
     where confrelid='public.news_claim_evidence'::regclass and contype='f'
       and conrelid in ('public.news_developing_stories'::regclass,
         'public.news_story_members'::regclass,'public.news_future_events'::regclass)
       and confdeltype in ('a','r') and convalidated loop
    blocked:=blocked+1;
  end loop;
  if blocked<>3 then raise exception 'Expected three non-cascading references'; end if;
  -- The publication guard must fire before the FKs. Check both layers.
  begin
    delete from public.news_claim_evidence;
    raise exception 'Published evidence removed';
  exception when raise_exception then
    if sqlerrm <> 'Unpublish before changing evidence' then raise; end if;
  end;
  -- Each subtransaction unpublishes first. A failed deletion must restore
  -- the publication and every curated link before testing the next case.
  begin
    update public.news_articles set status='draft';
    select anchor_article_id into strict anchor_id from public.news_developing_stories;
    update public.news_articles set analysis_lease=lease,lease_until=now()+interval '1 minute'
       where id=anchor_id;
    perform public.samaj_finish_analysis(anchor_id,lease,
      '{"quality":{"version":"gu-evidence-v3","passed":true},"intelligence":{"eventKey":"restore-anchor-test"}}'::jsonb);
    raise exception 'Anchor evidence removed';
  exception when foreign_key_violation then
    get stacked diagnostics dependency=table_name;
    if dependency is distinct from 'news_developing_stories' then raise; end if;
  end;
  begin
    update public.news_articles set status='draft';
    delete from public.news_future_events;
    delete from public.news_claim_evidence where article_id=(select article_id from public.news_story_members);
    raise exception 'Member evidence removed';
  exception when foreign_key_violation then null; end;
  begin
    update public.news_articles set status='draft';
    delete from public.news_story_members;
    delete from public.news_claim_evidence where article_id=(select article_id from public.news_future_events);
    raise exception 'Calendar evidence removed';
  exception when foreign_key_violation then null; end;
  if (select count(*) from public.news_claim_evidence)<>4 then raise exception 'Evidence changed'; end if;
end $$;
set local role anon;
do $$
begin
 if (public.samaj_search('તાલીમ')->>'total')::int is distinct from 2
    or jsonb_array_length(public.samaj_future_watch()) is distinct from 1
    or jsonb_array_length(public.samaj_developing_stories((select min(id) from public.news_articles))) is distinct from 1
    then raise exception 'Restored public routes disagree'; end if;
end $$;
reset role;
-- Prove the dependency order for a reviewed replacement on the isolated
-- target. Replay the same retained facts, preserving IDs. Never re-publish.
savepoint review_copy;
update public.news_articles set status='draft';
create temporary table retained as select * from public.news_claim_evidence;
delete from public.news_future_events;
delete from public.news_story_members;
delete from public.news_developing_stories;
delete from public.news_claim_evidence;
insert into public.news_claim_evidence overriding system value select * from retained;
do $$
begin
 if exists(table retained except table public.news_claim_evidence)
    or exists(table public.news_claim_evidence except table retained)
    or exists(select from public.news_articles where status<>'draft') then
   raise exception 'Withdrawn evidence replacement failed';
 end if;
end $$;
rollback to review_copy;
-- Create a temporary editor membership, re-test row access, then roll back.
do $$
declare fixture uuid := (select id from auth.users order by id limit 1);
begin
 perform set_config('request.jwt.claim.sub',fixture::text,true);
 insert into public.news_admin_members(user_id) values(fixture);
 update public.news_articles set status='draft' where original_url='https://fixture.invalid/document/1';
end $$;
set local role authenticated;
do $$
begin
 if (select count(*) from public.news_admin_queue())<>1
    or (select count(*) from public.news_articles)<>1 then
   raise exception 'Restored editor boundary failed'; end if;
end $$;
reset role;
rollback;
