-- Retain short source-provided RSS excerpts for grounded Gujarati drafts.
alter table public.news_articles add column if not exists source_excerpt text;
comment on column public.news_articles.source_excerpt is 'Short original publisher RSS summary for AI draft grounding; never a verified fact by itself.';
