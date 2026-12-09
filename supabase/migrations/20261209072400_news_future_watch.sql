-- Curated calendar of explicitly dated, source-attributed announcements.
-- Date-only precision; no inferred times, forecasts, seeded events or schedules.
create table public.news_future_events (
  article_id bigint not null references public.news_articles(id),
  claim_index integer not null,
  source_article_id bigint not null,
  event_date date not null,
  state text not null default 'draft' check(state in ('draft','published','withdrawn')),
  primary key(article_id,event_date),
  foreign key(article_id,claim_index,source_article_id)
    references public.news_claim_evidence(article_id,claim_index,source_article_id)
);
create index news_future_date_idx on public.news_future_events(event_date,article_id) where state='published';
alter table public.news_future_events enable row level security;
revoke all on public.news_future_events from public,anon,authenticated;
grant select on public.news_future_events to anon,authenticated;
grant select,insert,update,delete on public.news_future_events to service_role;

-- Require the precise ISO date in a retained primary-source quote. This is
-- a necessary consistency check, not proof that the quote announces an event.
-- Operators must review meaning, schedule changes, cancellations and date precision.
create policy news_future_event_read on public.news_future_events
for select to anon,authenticated using (
  state='published'
  and event_date between (now() at time zone 'Asia/Kolkata')::date
    and (now() at time zone 'Asia/Kolkata')::date+90
  and exists(
    select 1 from public.news_articles a
    join public.news_claim_evidence e on e.article_id=a.id
    where a.id=news_future_events.article_id and a.status='published'
      and a.published_at<=now() and a.source_published_at<=now()
      and a.evidence_state in ('primary_document','corroborated')
      and e.claim_index=news_future_events.claim_index
      and e.source_article_id=news_future_events.source_article_id
      and e.source_type='primary' and e.claim_kind='attributed_report'
      and e.quote ~ ('(^|[^0-9])'||to_char(news_future_events.event_date,'YYYY-MM-DD')||'([^0-9]|$)')
  )
);
create function public.samaj_future_watch()
returns jsonb language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(q) order by q.event_date,q.article_id),'[]'::jsonb)
  from (
    select f.article_id,f.event_date,a.title_gu,a.main_topics,a.source_published_at,
      e.publisher,e.evidence_url,e.claim_text
    from public.news_future_events f
    join public.news_articles a on a.id=f.article_id
    join public.news_claim_evidence e on e.article_id=f.article_id
      and e.claim_index=f.claim_index and e.source_article_id=f.source_article_id
    where f.state='published' and f.event_date between (now() at time zone 'Asia/Kolkata')::date
      and (now() at time zone 'Asia/Kolkata')::date+90
    order by f.event_date,f.article_id limit 50
  ) q;
$$;
revoke all on function public.samaj_future_watch() from public,anon,authenticated,service_role;
grant execute on function public.samaj_future_watch() to anon,authenticated;
