-- Curated multi-event stories, separate from the existing published event-key constraint.
-- This migration creates no story, runs no external jobs and changes no publication gate.
create table public.news_developing_stories (
  anchor_article_id bigint primary key references public.news_articles(id),
  anchor_claim_index integer not null,
  anchor_source_article_id bigint not null,
  state text not null default 'draft' check (state in ('draft','published','archived')),
  created_at timestamptz not null default now(),
  foreign key (anchor_article_id,anchor_claim_index,anchor_source_article_id)
    references public.news_claim_evidence(article_id,claim_index,source_article_id)
);
create table public.news_story_members (
  anchor_article_id bigint not null references public.news_developing_stories(anchor_article_id),
  article_id bigint not null references public.news_articles(id),
  claim_index integer not null,
  source_article_id bigint not null,
  relation_kind text not null check (relation_kind in ('follow_up','correction','context')),
  primary key (anchor_article_id,article_id),
  check (anchor_article_id <> article_id),
  foreign key (article_id,claim_index,source_article_id)
    references public.news_claim_evidence(article_id,claim_index,source_article_id)
);
create index news_story_member_article_idx on public.news_story_members(article_id,anchor_article_id);
alter table public.news_developing_stories enable row level security;
alter table public.news_story_members enable row level security;
revoke all on public.news_developing_stories,public.news_story_members from public,anon,authenticated;
grant select on public.news_developing_stories,public.news_story_members to anon,authenticated;
grant select,insert,update,delete on public.news_developing_stories,public.news_story_members to service_role;

-- Invoker RLS on articles/evidence continues to apply. Withdrawing an anchor
-- hides its story; withdrawing a member hides just that member.
create policy news_developing_story_read on public.news_developing_stories
for select to anon,authenticated using (
  state='published' and exists (
    select 1 from public.news_articles a
    join public.news_claim_evidence e on e.article_id=a.id
    where a.id=anchor_article_id and a.status='published'
      and a.published_at<=now() and a.source_published_at<=now()
      and a.evidence_state in ('primary_document','corroborated')
      and e.claim_index=anchor_claim_index and e.source_article_id=anchor_source_article_id
  )
);
create policy news_story_member_read on public.news_story_members
for select to anon,authenticated using (
  exists (select 1 from public.news_developing_stories s
          where s.anchor_article_id=news_story_members.anchor_article_id and s.state='published')
  and exists (
    select 1 from public.news_articles a join public.news_claim_evidence e on e.article_id=a.id
    where a.id=news_story_members.article_id and a.status='published'
      and a.published_at<=now() and a.source_published_at<=now()
      and a.evidence_state in ('primary_document','corroborated')
      and e.claim_index=news_story_members.claim_index and e.source_article_id=news_story_members.source_article_id
  )
);

-- No security definer: public calls cannot bypass article or evidence policies.
-- Return at most five stories and thirty entries each, including the anchor.
create function public.samaj_developing_stories(p_article bigint)
returns jsonb language sql stable security invoker set search_path='' as $$
with selected as (
  select s.* from public.news_developing_stories s
  where s.state='published' and (s.anchor_article_id=p_article or exists (
    select 1 from public.news_story_members m
    where m.anchor_article_id=s.anchor_article_id and m.article_id=p_article))
  order by s.anchor_article_id desc limit 5
), story_rows as (
  select s.anchor_article_id, a.title_gu,
    (select coalesce(jsonb_agg(to_jsonb(q) order by q.source_date,q.article_id),'[]'::jsonb)
     from (
       select x.* from (
         select a.id as article_id,a.title_gu,a.description_gu,a.source_published_at as source_date,
           'anchor'::text as relation_kind,a.evidence_state,e.evidence_url,e.publisher
         from public.news_claim_evidence e where e.article_id=a.id
           and e.claim_index=s.anchor_claim_index and e.source_article_id=s.anchor_source_article_id
         union all
         select b.id,b.title_gu,b.description_gu,b.source_published_at,m.relation_kind,b.evidence_state,e.evidence_url,e.publisher
         from public.news_story_members m join public.news_articles b on b.id=m.article_id
         join public.news_claim_evidence e on e.article_id=b.id and e.claim_index=m.claim_index and e.source_article_id=m.source_article_id
         where m.anchor_article_id=s.anchor_article_id and b.status='published' and b.published_at<=now()
           and b.source_published_at<=now() and b.evidence_state in ('primary_document','corroborated')
       ) x order by (x.relation_kind='anchor') desc,x.source_date desc,x.article_id desc limit 30
     ) q) as entries
  from selected s join public.news_articles a on a.id=s.anchor_article_id
  where a.status='published' and a.published_at<=now() and a.source_published_at<=now()
    and a.evidence_state in ('primary_document','corroborated')
)
select coalesce(jsonb_agg(to_jsonb(story_rows) order by anchor_article_id desc),'[]'::jsonb)
from story_rows;
$$;
revoke all on function public.samaj_developing_stories(bigint) from public,anon,authenticated;
grant execute on function public.samaj_developing_stories(bigint) to anon,authenticated;


-- Private, deterministic candidate discovery. Exact shared source AND claim
-- support is necessary, not sufficient, for an editor to approve a link.
-- This is a read-only suggestion, never a publication or membership operation.
create function public.samaj_story_candidates(p_article bigint,p_limit integer default 10)
returns jsonb language sql stable security invoker set search_path='' as $$
with target as materialized (
  select a.* from public.news_articles a
  where a.id=p_article and a.status='published' and a.published_at<=now()
    and a.source_published_at<=now() and a.evidence_state in ('primary_document','corroborated')
    and news_internal.evidence_ok(a)
), matches as (
  select distinct on (b.id) b.id as anchor_article_id,t.id as article_id,
    b.title_gu as anchor_title_gu,t.title_gu as article_title_gu,
    be.claim_index as anchor_claim_index,be.source_article_id as anchor_source_article_id,
    te.claim_index,te.source_article_id,te.evidence_url,te.publisher,
    b.source_published_at as anchor_source_date,
    'shared_exact_claim_source'::text as reason
  from target t
  join public.news_claim_evidence te on te.article_id=t.id
  join public.news_claim_evidence be on be.source_article_id=te.source_article_id
    and be.claim_text=te.claim_text and be.quote=te.quote and be.claim_kind=te.claim_kind
    and be.evidence_url=te.evidence_url
  join public.news_articles b on b.id=be.article_id
  where b.id<>t.id and b.status='published' and b.published_at<=now()
    and b.evidence_state in ('primary_document','corroborated')
    and b.source_published_at between t.source_published_at-interval '30 days' and t.source_published_at
    and (b.source_published_at,b.id)<(t.source_published_at,t.id)
    and b.main_topics && t.main_topics
    and b.duplicate_of is null and t.duplicate_of is null
    and (b.event_key is null or t.event_key is null or b.event_key<>t.event_key)
    and (b.content_fingerprint is null or t.content_fingerprint is null or b.content_fingerprint<>t.content_fingerprint)
    and not exists(select 1 from public.news_story_members m
      where m.anchor_article_id=b.id and m.article_id=t.id)
    and not exists(select 1 from public.news_developing_stories s
      where s.anchor_article_id=b.id and s.state='archived')
    and news_internal.evidence_ok(b)
  order by b.id,be.claim_index,te.claim_index,te.source_article_id
), bounded as (
  select * from matches order by anchor_source_date desc,anchor_article_id desc
  limit least(20,greatest(1,coalesce(p_limit,10)))
)
select coalesce(jsonb_agg(to_jsonb(bounded) order by anchor_source_date desc,anchor_article_id desc),'[]'::jsonb)
from bounded;
$$;
revoke all on function public.samaj_story_candidates(bigint,integer) from public,anon,authenticated;
grant execute on function public.samaj_story_candidates(bigint,integer) to service_role;
