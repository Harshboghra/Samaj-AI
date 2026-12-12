# Run Samaj AI on an isolated local stack

Use a fresh directory on a development computer, Docker with space for the full Supabase image set, Supabase CLI 3.5.0, Node 20.19 or newer, Deno 2.9.8 and Python 3.11 or newer. Start in the repository root. Check that ports 54321, 54322 and 8787 are free. The configuration identifies this stack as `samaj-local`. Use it on a private development machine. Local email confirmation is disabled for the disposable authentication tests.

```sh
repo_dir=$PWD
stack_dir=$(mktemp -d)
mkdir -p "$stack_dir/supabase"
cp supabase/self-host/config.json "$stack_dir/supabase/config.json"
cp -R supabase/functions "$stack_dir/supabase/"
supabase start --workdir "$stack_dir"
docker exec supabase_db_samaj-local mkdir -p /tmp/samaj-source
docker cp "$repo_dir/supabase/." supabase_db_samaj-local:/tmp/samaj-source/
docker exec supabase_db_samaj-local psql -X -U postgres -d postgres -f /tmp/samaj-source/self-host/bootstrap.sql
docker exec supabase_db_samaj-local psql -X -U postgres -d postgres -f /tmp/samaj-source/self-host/verify.sql
```

The bootstrap applies the 32 historical migrations and the [four release migrations](RELEASE-REQUIREMENTS.md#upgrade-order-and-api-compatibility) in their original introduction order, including same-day migrations with duplicate version numbers. It checks for an existing Samaj installation, holds a transaction lock and commits once. It supplies the fresh-install policy transition and both publication schedules. PostgreSQL needs the Supabase Auth schema and roles, pgcrypto, Vault, pg_cron and pg_net. Use this entry point only on a dedicated empty instance. Keep the historical directory out of the CLI migration discovery path for this setup. A second bootstrap on an initialized database aborts.

## Frontend and authentication

```sh
npm ci
cp .env.example .env.local
```

Put the local gateway URL and its publishable or anon key into the two Vite settings in `.env.local`. Keep the CLI status output on the local machine. Expose only the browser key to Vite. Start with `npm run dev`. The six topic pages work with an empty database and show an empty state until qualifying real articles are published.

To exercise signup, password login, signout and two independent users' RLS boundaries, supply the local anon key as `SAMAJ_LOCAL_ANON_KEY` and run `node tests/local-auth.mjs`. It creates disposable local users and an editor access request. The standard gateway address is http://127.0.0.1:54321. A request grants no editor membership. Provision the first editor by inserting its confirmed Auth user ID into `public.news_admin_members` as the local database administrator.

## Worker and Edge Functions

The [staging and recovery guide](STAGING-AND-RECOVERY.md) defines each runtime switch. Both Edge handlers refuse POST with 503 by default, before backend access. A qualified Worker request with a valid token returns 503 without explicitly approved AI configuration. The pre-existing authentication checks still apply when work is enabled. Keep all switches off for isolated tests.

`worker/news-ai/entry.js` is the Worker module entrypoint. Keep the other three JavaScript modules beside it. To start the local Worker from the repository root:

```sh
npx --yes --package=workerd@1.20261203.1 workerd serve worker/news-ai/local.capnp
```

The local Worker listens on 127.0.0.1:8787 with outbound access disabled. It reads `NEWS_ANALYZE_TOKEN` from the process environment. Use the local Vault-generated trigger token for the Worker when connecting the components. Transfer it directly through your secret store. The Worker answers GET with 405 and POST without a valid token with 401. The local configuration makes no hosted AI calls. The code uses a Cloudflare Workers AI binding named `AI` for real inference. An operator who later enables inference must configure that binding on their own dedicated Worker and supply its HTTPS URL as `NEWS_ANALYZE_URL`.

The feed collector accepts HTTPS feeds from the operator's source catalog. Each redirect must stay on the configured feed origin or an HTTPS host explicitly approved for that source. Review the source's identity and rights before adding a redirect destination. The deadline covers the entire redirect chain.

The Supabase runtime supplies `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to the two Edge Functions. Each checks the custom `x-ingest-token` against a hash in the database before doing work. The gateway setting `verify_jwt: false` applies only to these two endpoints. The authenticated analysis function forwards the trigger token to the configured Worker and rejects redirects. Configure `NEWS_ANALYZE_URL` in the Edge environment with a trusted HTTPS endpoint. For a fully local transport test use HTTPS endpoints resolvable and trusted inside the database and Edge containers. Their loopback addresses refer to those containers.

## Scheduling and tests

All five Samaj jobs start disabled. Inspect their names, UTC schedules and `active` flags in `cron.job`. The two HTTP commands queue zero requests while the operator-owned Vault secret `samaj_news_project_url` is missing. The other required secret, `samaj_news_ingest_token_20261019`, is generated during bootstrap. The 01:30 UTC publication check corresponds to 07:00 IST. Enable an individual job with `cron.alter_job` only after validating its destination and credentials in the isolated stack. Check execution in `cron.job_run_details`. An empty edition is withheld.

```sh
npm test
npm run test:db
npm run typecheck
npm run build
(cd supabase/functions/samaj-news-ingest && deno check --frozen index.ts && deno test --frozen && deno audit --lock=deno.lock)
(cd supabase/functions/samaj-news-analyze && deno check --frozen index.ts && deno audit --lock=deno.lock)
```

Use `npm run build:release` from a clean reviewed checkout to produce a local distribution with its pinned source archives and notices. Output goes to `release/<commit>/`. Keep that directory private until ownership, content permissions and publication approval are settled.
