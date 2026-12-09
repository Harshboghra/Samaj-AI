-- Daily source ingestion at 05:45 IST (00:15 UTC).
-- Only draft/unverified articles are stored. Publishing at 07:00 IST is NOT enabled yet.
-- JWT-free endpoint authenticates an independent secret stored in Vault, not the MyTask secret.
select cron.schedule('samaj-news-collect-0545-ist','15 0 * * *', $job$
select net.http_post(
  url := rtrim(cfg.base_url, '/') || '/functions/v1/samaj-news-ingest',
  headers := jsonb_build_object('Content-Type','application/json','x-ingest-token',cfg.trigger_token),
  body := '{}'::jsonb,
  timeout_milliseconds := 90000
)
from (
  select
    (select decrypted_secret from vault.decrypted_secrets where name='samaj_news_project_url') as base_url,
    (select decrypted_secret from vault.decrypted_secrets where name='samaj_news_ingest_token_20261019') as trigger_token
) cfg
where cfg.base_url ~ '^https://[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]{1,5})?/?$'
  and cfg.trigger_token ~ '^[0-9a-f]{64}$';
$job$);

-- Source currently returns HTTP 403; keep disabled until replaced with a permitted feed.
update public.news_sources set active = false where name = 'NASA JPL Robotics';
