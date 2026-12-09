-- Samaj AI Phase 2: isolated public-read news tables.
-- Existing MyTask tables and user records are not modified.
create table if not exists public.news_sources (
  id bigint generated always as identity primary key,
  name text not null,
  homepage_url text,
  feed_url text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint news_sources_name_unique unique (name)
);
create table if not exists public.news_editions (
  id bigint generated always as identity primary key,
  edition_date date not null unique,
  title_gu text not null,
  summary_gu text not null,
  publish_at timestamptz not null,
  status text not null default 'draft' check (status in ('draft','review','published')),
  published_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.news_articles (
  id bigint generated always as identity primary key,
  source_id bigint references public.news_sources(id) on delete set null,
  edition_id bigint references public.news_editions(id) on delete set null,
  original_url text not null unique,
  original_title text,
  category text not null check (category in ('AI & Tech','Robotics','Finance','Global','Future & Jobs')),
  title_gu text not null,
  description_gu text not null default '',
  overview_gu text not null default '',
  why_gu text not null default '',
  human_impact_gu text not null default '',
  outlook_gu text not null default '',
  tags text[] not null default '{}'::text[],
  reading_minutes smallint not null default 4 check (reading_minutes between 1 and 90),
  tone text not null default 'blue' check (tone in ('blue','purple','orange','green','pink')),
  source_published_at timestamptz,
  verification_status text not null default 'unverified'
    check (verification_status in ('unverified','single_source','cross_checked','official')),
  status text not null default 'draft' check (status in ('draft','review','published')),
  published_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.news_connections (
  id bigint generated always as identity primary key,
  article_id bigint not null references public.news_articles(id) on delete cascade,
  category text not null,
  title_gu text not null,
  explanation_gu text not null,
  created_at timestamptz not null default now()
);
create index if not exists news_articles_published_idx on public.news_articles(published_at desc, id desc)
  where status = 'published';
create index if not exists news_articles_sector_idx on public.news_articles(category, published_at desc)
  where status = 'published';
create index if not exists news_connections_article_idx on public.news_connections(article_id);

alter table public.news_sources enable row level security;
alter table public.news_editions enable row level security;
alter table public.news_articles enable row level security;
alter table public.news_connections enable row level security;

-- Secure default: public readers cannot write any data.
revoke all on table public.news_sources, public.news_editions, public.news_articles, public.news_connections from anon, authenticated;
grant select on table public.news_sources, public.news_editions, public.news_articles, public.news_connections to anon, authenticated;

create policy "news_sources_public_active" on public.news_sources
  for select to anon, authenticated using (active = true);
create policy "news_editions_public_published" on public.news_editions
  for select to anon, authenticated using (status = 'published' and published_at <= now());
create policy "news_articles_public_verified" on public.news_articles
  for select to anon, authenticated using
  (status = 'published' and published_at <= now() and verification_status <> 'unverified');
create policy "news_connections_public_article" on public.news_connections
  for select to anon, authenticated using (
    exists (
      select 1 from public.news_articles a
      where a.id = news_connections.article_id
        and a.status = 'published' and a.published_at <= now()
        and a.verification_status <> 'unverified'
    )
  );
