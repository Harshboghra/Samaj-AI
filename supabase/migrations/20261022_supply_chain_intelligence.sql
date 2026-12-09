-- Samaj AI: supply chain intelligence is interpretive context, not independent verification.
-- Keep AI draft chain paths inaccessible to public until editorial publication.
alter table public.news_articles
 add column if not exists supply_chain_analysis jsonb not null default '[]'::jsonb;
alter table public.news_articles
 add column if not exists supply_chain_analyzed_at timestamptz;
alter table public.news_articles
 add column if not exists supply_chain_model text;
alter table public.news_articles
 add constraint news_chain_analysis_array check (jsonb_typeof(supply_chain_analysis) = 'array');
comment on column public.news_articles.supply_chain_analysis is 'AI-assisted, explicitly hypothetical industry chain ripple paths. Reviewer checks facts before publication.';
