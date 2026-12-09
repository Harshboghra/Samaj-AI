-- Samaj AI admin review experience.
-- Keep anonymous visitors blocked; allow only member editors to read stored evidence.
grant select on public.news_evidence to authenticated;
drop policy if exists "news_evidence_editor_read" on public.news_evidence;
create policy "news_evidence_editor_read" on public.news_evidence
  for select to authenticated
  using (exists (
    select 1 from public.news_admin_members m
    where m.user_id = (select auth.uid())
  ));
-- Prioritize Gujarati drafts waiting for editorial review over newly ingested headlines.
create or replace function public.news_admin_queue()
returns setof public.news_articles
language sql stable security definer
set search_path = ''
as $func$
 select a.*
 from public.news_articles a
 where a.status = 'draft'
   and exists (
     select 1 from public.news_admin_members m
     where m.user_id = (select auth.uid())
   )
 order by case when a.analysis_status = 'review' then 0 else 1 end,
          a.source_published_at desc nulls last,
          a.id desc
 limit 150
$func$;
revoke all on function public.news_admin_queue() from public, anon;
grant execute on function public.news_admin_queue() to authenticated;