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
# A fault at any migration boundary must restore the *original* data,
# publication gate, search, grants and schema. Never accept an unrelated error.
files=(
  20261209072300_news_developing_stories.sql
  20261209072400_news_future_watch.sql
  20261209140000_news_independent_evidence.sql
  20261212075436_news_public_columns.sql
)
schema_snapshot(){
  sql -qAtc "select md5(concat_ws('|',
    pg_get_functiondef('news_internal.evidence_ok(public.news_articles)'::regprocedure),
    pg_get_functiondef('public.samaj_search(text,text,bigint,integer,integer)'::regprocedure),
    (select string_agg(to_jsonb(g)::text,',' order by to_jsonb(g)::text)
     from information_schema.column_privileges g where table_schema='public' and table_name in ('news_articles','news_sources')),
    (select string_agg(to_jsonb(s)::text,',' order by id) from public.news_sources s)))"
}
initial_schema=$(schema_snapshot)
args=()
for file in "${files[@]}"; do
  args+=(-f "$root/migrations/$file")
  if err=$(sql -q -1 "${args[@]}" -c 'select 1/0' 2>&1); then
    echo 'Injected migration failure unexpectedly committed'; exit 1
  fi
  [[ "$err" == *'division by zero'* && "$(snapshot)" == "$before" ]]
  [[ "$(schema_snapshot)" == "$initial_schema" && "$(sql -At -f "$root/self-host/beta-preflight.sql")" == "$expected" ]]
  echo "PASS atomic rollback through $file"
done
sql -1 "${args[@]}"
# Second application must stop at the first conflict. Never auto-repair history.
after_schema=$(schema_snapshot)
if err=$(sql -q -1 "${args[@]}" 2>&1); then exit 1; fi
[[ "$err" == *'already exists'* && "$(schema_snapshot)" == "$after_schema" ]]
echo 'PASS repeat migration refused without changes'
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
