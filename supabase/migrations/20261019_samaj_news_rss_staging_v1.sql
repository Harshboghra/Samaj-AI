
-- Phase 3 RSS news staging. Does not modify MyTask resources.
alter table public.news_sources
  add column if not exists default_category text not null default 'Global',
  add column if not exists filter_keywords text[] not null default '{}'::text[],
  add column if not exists last_checked_at timestamptz;

create table if not exists public.news_ingest_runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  status text not null default 'running' check (status in ('running', 'success', 'partial', 'failed')),
  sources_checked integer not null default 0,
  items_seen integer not null default 0,
  items_inserted integer not null default 0,
  errors jsonb not null default '[]'::jsonb
);

create table if not exists public.news_ingest_auth (
  id integer primary key default 1 check (id = 1),
  token_hash text not null
);
alter table public.news_ingest_runs enable row level security;
alter table public.news_ingest_auth enable row level security;
revoke all on public.news_ingest_runs, public.news_ingest_auth from anon, authenticated;
-- No anon / authenticated policies: only the server-side service role can see these rows.

insert into public.news_sources(name,homepage_url,feed_url,default_category,filter_keywords)
values
 ('BBC Technology','https://www.bbc.com/news/technology','https://feeds.bbci.co.uk/news/technology/rss.xml','AI & Tech', '{}'::text[]),
 ('BBC Business','https://www.bbc.com/news/business','https://feeds.bbci.co.uk/news/business/rss.xml','Finance','{}'::text[]),
 ('BBC World','https://www.bbc.com/news/world','https://feeds.bbci.co.uk/news/world/rss.xml','Global','{}'::text[]),
 ('Google Blog','https://blog.google/','https://blog.google/rss','AI & Tech',array['ai','gemini','artificial intelligence','robot','machine learning','deepmind']),
 ('Federal Reserve Monetary Policy','https://www.federalreserve.gov/','https://www.federalreserve.gov/feeds/press_monetary.xml','Finance','{}'::text[]),
 ('NASA JPL Robotics','https://www.jpl.nasa.gov/','https://www.jpl.nasa.gov/feeds/news/','Robotics',array['robot','rover','autonomous','drone','automation','robotics'])
on conflict(name) do nothing;

-- An independent 256-bit token stored encrypted with Supabase Vault.
select vault.create_secret(
  encode(extensions.gen_random_bytes(32), 'hex'),
  'samaj_news_ingest_token_20261019',
  'Samaj AI Phase 3 internal trigger token'
)
where not exists (select 1 from vault.secrets where name='samaj_news_ingest_token_20261019');

insert into public.news_ingest_auth(id,token_hash)
select 1, encode(extensions.digest(decrypted_secret,'sha256'),'hex')
from vault.decrypted_secrets
where name='samaj_news_ingest_token_20261019'
on conflict (id) do update set token_hash=excluded.token_hash;
