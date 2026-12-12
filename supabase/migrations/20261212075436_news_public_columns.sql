-- Browser reads need row eligibility AND a bounded set of columns. Neither private
-- review fields nor future operational columns belong to the public contract.
revoke select on public.news_articles, public.news_sources from public, anon, authenticated;
grant select (
  id, source_id, edition_id, status, published_at, source_published_at,
  original_url, original_title, category, title_gu, description_gu, overview_gu,
  why_gu, human_impact_gu, outlook_gu, tags, reading_minutes, tone, verification_status,
  supply_chain_analysis, main_topics, selection_outcome, importance_score, evidence_state,
  intelligence, source_excerpt, analysis_status, reviewed_at
) on public.news_articles to anon, authenticated;
grant select (id, name, homepage_url, active) on public.news_sources to anon, authenticated;

-- The legacy connection policy needs analysis_status and reviewed_at. Search uses
-- the published source excerpt and keeps its existing invoker permissions, result
-- shape, Gujarati substring matching and ranking. Only materialize card fields.
create or replace function public.samaj_search(
  p_query text default '', p_topic text default null, p_subtopic bigint default null,
  p_offset integer default 0, p_limit integer default 20
) returns jsonb language sql stable security invoker set search_path='' as $$
  with args as (select left(btrim(coalesce(p_query,'')),120) q),
  matched as (
    select a.id,a.title_gu,a.description_gu,a.main_topics,a.selection_outcome,
           a.importance_score,a.source_published_at,a.published_at,a.verification_status,
           a.evidence_state,a.original_url
    from public.news_articles a cross join args
    where a.status='published' and a.published_at<=now() and cardinality(a.main_topics)>0
      and (p_topic is null or p_topic=any(a.main_topics))
      and (p_subtopic is null or exists (
        select 1 from public.news_subtopic_articles m
        where m.article_id=a.id and m.subtopic_id=p_subtopic))
      and (args.q='' or to_tsvector('simple',coalesce(a.original_title,'')||' '||
        a.title_gu||' '||a.description_gu||' '||coalesce(a.source_excerpt,'')) @@ plainto_tsquery('simple',args.q)
        or position(lower(args.q) in lower(coalesce(a.original_title,'')||' '||
          a.title_gu||' '||a.description_gu||' '||coalesce(a.source_excerpt,'')||' '||
          array_to_string(a.tags,' ')||' '||coalesce(a.intelligence->>'entities','')))>0)
  ), page as (
    select * from matched
    order by source_published_at::date desc,importance_score desc,source_published_at desc,id desc
    limit least(greatest(p_limit,1),50) offset greatest(p_offset,0)
  )
  select jsonb_build_object(
    'articles',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),
    'total',(select count(*) from matched),
    'subtopics',coalesce((select jsonb_agg(to_jsonb(s)) from (
      select s.* from public.news_subtopics s cross join args
      where s.state='active' and (p_topic is null or s.topic_slug=p_topic)
        and (args.q='' or position(lower(args.q) in lower(s.name_gu||' '||replace(s.slug,'-',' ')))>0)
      order by s.updated_at desc limit 20
    ) s),'[]'::jsonb));
$$;

-- An editorial text change cannot inherit the previous machine audit. A fresh
-- analysis completion writes its own receipt and analyzed_at in the same update.
create function news_internal.invalidate_edited_draft()
returns trigger language plpgsql set search_path='' as $$
begin
  if old.status='draft' and old.quality_check is not null
      and new.analyzed_at is not distinct from old.analyzed_at
      and (new.title_gu,new.description_gu,new.overview_gu,new.why_gu,new.human_impact_gu,new.outlook_gu,new.review_notes)
      is distinct from (old.title_gu,old.description_gu,old.overview_gu,old.why_gu,old.human_impact_gu,old.outlook_gu,old.review_notes)
  then
    new.quality_check := null;
    new.auto_checked_at := null;
  end if;
  return new;
end $$;
revoke all on function news_internal.invalidate_edited_draft() from public, anon, authenticated;
grant execute on function news_internal.invalidate_edited_draft() to service_role;
create trigger news_invalidate_edited_draft before update of
  title_gu,description_gu,overview_gu,why_gu,human_impact_gu,outlook_gu,review_notes on public.news_articles
  for each row execute function news_internal.invalidate_edited_draft();

-- A collector cycle with no due sources must close, without counting as a
-- successful collection for news_update_status.
alter table public.news_ingest_runs
  drop constraint news_ingest_runs_status_check,
  add constraint news_ingest_runs_status_check
    check (status in ('running','success','partial','failed','idle'));
