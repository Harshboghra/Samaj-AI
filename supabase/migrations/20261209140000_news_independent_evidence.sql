-- Tighten future publication decisions. Existing articles and grants are preserved.
create or replace function news_internal.evidence_ok(a public.news_articles)
returns boolean language sql stable set search_path='' as $$
 with claims as (
   select item->>'text' as claim_text, item->>'kind' as kind, n - 1 as idx
   from jsonb_array_elements(case when jsonb_typeof(a.intelligence->'claims')='array'
     then a.intelligence->'claims' else '[]'::jsonb end) with ordinality c(item,n)
 ), matched as (
   select c.idx, c.kind, e.source_type, s.source_kind, s.independence_confirmed,
     lower(normalize(btrim(s.origin_group), NFKC)) as origin,
     lower(substring(d.original_url from '^https://([A-Za-z0-9.-]+)(?::443)?(?:[/?#]|$)')) as host,
     coalesce(substring(split_part(split_part(d.original_url,'?',1),'#',1) from '^https://[^/]+(/.*)$'),'/') as path,
     split_part(d.original_url,'/',3)=any(s.allowed_hosts) and exists (
       select 1 from unnest(s.owned_entities) entity where position(lower(entity) in lower(c.claim_text))>0
     ) as owned
   from claims c
   join public.news_claim_evidence e on e.article_id=a.id and e.claim_index=c.idx
     and e.claim_text=c.claim_text and e.claim_kind=c.kind
   join public.news_articles d on d.id=e.source_article_id and d.original_url=e.evidence_url
   join public.news_sources s on s.id=d.source_id and s.active and s.origin_group=e.origin_group
   where e.checked_at<=now() and btrim(s.origin_group)<>'' and length(btrim(e.quote))>=20
     and position(lower(e.quote) in lower(coalesce(d.original_title,'')||' '||coalesce(d.source_excerpt,'')))>0
 ), documents as (
   select idx,host,path,min(origin) as origin from matched
   where host is not null and source_type='independent' and source_kind='publisher' and independence_confirmed
   group by idx,host,path having count(distinct origin)=1
 )
 select coalesce(a.evidence_state in ('primary_document','corroborated')
   and a.intelligence->>'conflict'='false' and (select count(*) from claims) between 1 and 5
   and not exists (
     select 1 from claims c where not (
       (c.kind='attributed_report' and exists (select 1 from matched m where m.idx=c.idx
          and m.source_type='primary' and m.source_kind='primary' and m.owned))
       or (c.kind in ('attributed_report','confirmed_fact') and
          (select count(distinct d.origin) from documents d where d.idx=c.idx)>=2)
     ) or c.kind is null
   ),false);
$$;
