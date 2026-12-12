#!/usr/bin/env bash
# CI-only rehearsal against the disposable runner's local Docker database.
# No provider endpoint, credentials, production data or downloadable dump.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]] || { echo 'Requires a disposable GitHub-hosted runner'; exit 1; }
db=supabase_db_samaj-local
[[ "$(docker inspect --format '{{.State.Running}}' "$db")" == true ]]
sql(){ docker exec "$db" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }
root=/tmp/samaj-source
# Bootstrap must have run in baseline-only mode on the new runner database.
[[ "$(sql -Atc "select count(*) from public.news_articles")" == 0 ]]
[[ "$(sql -Atc "select count(*) from cron.job where jobname like 'samaj-%' and active")" == 0 ]]
[[ "$(sql -Atc "select count(*) from vault.secrets where name='samaj_news_project_url'")" == 0 ]]
[[ "$(sql -Atc "select to_regclass('public.news_developing_stories') is null")" == t ]]
# Assert every flag of the exact read-only hosted preflight.
expected='t|t|t|t|t|t|t|t|t|t'
[[ "$(sql -At -f "$root/self-host/beta-preflight.sql")" == "$expected" ]]
# Add one synthetic draft only; no real news, user data or auth material.
sql -c "insert into public.news_articles(original_url,original_title,category,title_gu,description_gu,status) values('https://example.invalid/local-recovery-fixture','Local recovery fixture','Global','સ્થાનિક પરીક્ષણ','Synthetic recovery fixture','draft');"
snapshot(){ sql -Atc "select md5(to_jsonb(a)::text) from public.news_articles a where original_url='https://example.invalid/local-recovery-fixture'"; }
before="$(snapshot)"
[[ "${#before}" == 32 ]]
dump="$(mktemp "$RUNNER_TEMP/samaj-recovery.XXXXXX")"
trap 'rm -f "$dump"' EXIT
chmod 600 "$dump"
# Selected-table logical backup, not a full project backup.
docker exec "$db" pg_dump -U postgres -d postgres -Fc --data-only --no-owner --no-privileges --table=public.news_articles > "$dump"
[[ -s "$dump" ]]
# Apply the four pending migrations in a single transaction.
sql -1 -f "$root/migrations/20261209072300_news_developing_stories.sql" -f "$root/migrations/20261209072400_news_future_watch.sql" -f "$root/migrations/20261209140000_news_independent_evidence.sql" -f "$root/migrations/20261212075436_news_public_columns.sql"
[[ "$(snapshot)" == "$before" ]]
[[ "$(sql -qAtc "set role anon; select count(*) from public.news_articles;")" == 0 ]]
# Simulate loss of the synthetic fixture and restore the selected table.
sql -c "delete from public.news_articles where original_url='https://example.invalid/local-recovery-fixture';"
[[ "$(sql -Atc "select count(*) from public.news_articles")" == 0 ]]
docker exec -i "$db" pg_restore -U postgres -d postgres --exit-on-error --single-transaction --data-only --no-owner --no-privileges < "$dump"
[[ "$(snapshot)" == "$before" ]]
[[ "$(sql -qAtc "set role anon; select count(*) from public.news_articles;")" == 0 ]]
sql -c "delete from public.news_articles where original_url='https://example.invalid/local-recovery-fixture';"
echo 'PASS isolated baseline upgrade, selected-table fixture backup/restore, exact row comparison and draft isolation'
