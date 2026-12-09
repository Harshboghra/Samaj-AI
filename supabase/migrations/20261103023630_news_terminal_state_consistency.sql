-- Keep archive state and analysis state consistent; retain original state for rollback.
insert into public.news_efficiency_rollout_backup(article_id,previous)
select id,to_jsonb(a) from public.news_articles a where status='draft' and queue_state='archived' and analysis_status='pending'
on conflict(article_id) do nothing;
update public.news_articles set analysis_status='rejected' where status='draft' and queue_state='archived' and analysis_status='pending';
select public.samaj_refresh_status();
