-- Every 2 hours run four AI Gujarati drafts, restricted by independent secret in Vault.
-- Approval/public publishing remains human-gated.
select cron.schedule('samaj-gujarati-ai-drafts', '10 */2 * * *', $job$
select net.http_post(
  url := rtrim(cfg.base_url, '/') || '/functions/v1/samaj-news-analyze',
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