drop policy if exists news_articles_public_editorial on public.news_articles;
create policy news_articles_public_editorial on public.news_articles for select to anon,authenticated
using (status='published' and published_at <= now()
 and analysis_status='approved' and reviewed_at is not null and reviewer_name is not null
 and verification_status in ('cross_checked','official'));
drop policy if exists news_connections_public_approved on public.news_connections;
create policy news_connections_public_approved on public.news_connections for select to anon,authenticated
using (exists(select 1 from public.news_articles a where a.id=news_connections.article_id
 and a.status='published' and a.published_at<=now()
 and a.analysis_status='approved' and a.reviewed_at is not null
 and a.verification_status in ('cross_checked','official')));
