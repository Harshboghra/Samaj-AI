-- Samaj AI: do not accept circular self-citations as independent verification.
-- This is a provenance check only; a human editor still verifies factual claims.
create or replace function news_internal.is_article_verified(
  p_article_id bigint, p_verification text
)
returns boolean
language sql stable
set search_path = ''
as $fn$
  select case
  when p_verification = 'official' then exists (
    select 1
    from public.news_evidence ev
    join public.news_articles a on a.id = ev.article_id
    where a.id = p_article_id
      and ev.evidence_type = 'official'
      and lower(split_part(ev.evidence_url,'?',1)) <> lower(split_part(a.original_url,'?',1))
  )
  when p_verification = 'cross_checked' then exists (
    select 1
    from public.news_evidence ev
    join public.news_articles a on a.id = ev.article_id
    left join public.news_sources src on src.id = a.source_id
    where a.id = p_article_id
      and ev.evidence_type = 'independent'
      and lower(split_part(ev.evidence_url,'?',1)) <> lower(split_part(a.original_url,'?',1))
      and lower(regexp_replace(split_part(ev.evidence_url,'/',3), '^www\.', '', 'i'))
          <> lower(regexp_replace(split_part(a.original_url,'/',3), '^www\.', '', 'i'))
      and (src.id is null or lower(btrim(ev.publisher_name)) <> lower(btrim(src.name)))
  )
  else false end
$fn$;
revoke all on function news_internal.is_article_verified(bigint,text) from public,anon,authenticated;
