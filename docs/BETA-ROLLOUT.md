# Samaj AI 2.0 beta rollout (plan, not authorization)

Use the [ordered staging, migration and rollback procedure](STAGING-AND-RECOVERY.md) for the consolidated release.

The public source branches and their CI results are not a production deployment. The initial beta can be scoped to the security foundation, topic comparisons, curated developing stories, private candidate suggestions and World Radar. Include later changes only if their exact combined commit passes review and tests.

## Gate 1 — owner-controlled access and review
- Protect main: require pull requests and successful CI, prohibit force pushes and deletion.
- Confirm production Supabase access for a read-only security audit; review RLS, grants, RPCs, Edge Function auth and existing schedule health. No secret values in Git or review logs.
- Review the stacked PRs in dependency order and confirm the exact candidate commit. Do not merge or deploy without explicit approval.

## Gate 2 — isolated staging
- Bootstrap the tested schema in a separate database; do not copy private production data or credentials.
- Test anonymous reads, independent user sessions, draft and retraction visibility, timeline and Radar empty/error states, mobile layout and real published evidence. Keep external jobs disabled until explicitly reviewed.
- Confirm real provider integration separately; fixture CI does not validate production credentials.
- Build corresponding-source release artifacts using the documented release build; verify the deployed site's source and notices.

## Gate 3 — production change plan and approval
- Inspect the current Pages Git integration and supported deployment route before changing it. Keep the existing site URL, old repository and last good deployment available until the new route is verified.
- Confirm database backup and restore readiness, review each migration and its dependency order, then use only the approved migration and environment. Do not run fresh bootstrap on production.
- Keep existing Supabase keys and project if secure; use separate staging resources. Store deployment credentials only in the designated secret store.
- Approve the exact release, schema change and deployment separately. Apply only approved pending migrations after validating client compatibility, then deploy and verify public reading, editor login, publication jobs and evidence access. Roll back frontend to the last good deployment if checks fail; assess database rollback separately rather than dropping populated tables.
- Do not delete the legacy repository or change its visibility as part of this rollout.

No date or availability guarantee is implied; gates, review and owner authorization determine readiness.

## Additional feature acceptance

The later draft features may be included only after their exact combined commit passes CI and staging acceptance. Verify Future Watch and curated stories on reviewed published records, withdrawn records, and empty databases. Verify Opportunity Radar, Truth vs Claim and the retrieval-only Ask page using public data, failure and no-match states. Do not represent Ask as generative question answering. Before enabling any future AI Q&A endpoint, require a separate security, privacy, grounding and cost review.

## Integration audit checkpoint

The combined feature branch has a passing CI receipt before the audit changes. The next audit commit must pass again. Local REST smoke checks cover the exact Radar, Opportunity, story and calendar API shapes on a fresh isolated database, including denied private candidate RPC and ordinary authenticated writes. These tests do not prove hosted REST configuration or real-data browser rendering. The main route cancels superseded requests and clears stale content while revalidating; browser navigation, slow network, mobile layout, and real evidence remain staging acceptance items. Do not treat this as a release approval.

## Existing-host migration and authorization preflight

Use the read-only `supabase/self-host/beta-preflight.sql` report before the [four release migrations](RELEASE-REQUIREMENTS.md#upgrade-order-and-api-compatibility) on a pre-beta schema. All returned flags must be true; separately review column types, the actual functions, policies, and migration history. Hosted migration timestamps can differ from historical source filenames: do not replay the historical directory or repair migration history automatically. Only the reviewed pending migrations may be applied after backup/restore readiness and explicit approval. Do not copy production-specific results into the public repository.

The existing editor RPCs deliberately use SECURITY DEFINER with membership checks and a fixed search path. An authenticated-definer advisor warning requires review, not blanket removal of editor access. Local tests now assert the explicit membership-denial errors for every source-distributed admin mutation, anonymous denial, self-grant denial and cross-user request denial. Hosted-only functions and configuration need separate review. The two scheduled Edge Functions use a separate stored-token verification mechanism; disabling gateway JWT verification is not a substitute for reviewing that guard and testing denied requests in staging. Keep the actual token, token hash, endpoint configuration and unrelated app records out of review artifacts.

## Backup and recovery acceptance

CI rehearses a pre-beta baseline upgrade on the disposable local database. The preflight must pass, a selected-table logical backup of a synthetic draft is taken, the four release migrations are applied in one transaction, and the fixture row is recovered and compared exactly. Anonymous reads must continue to hide the draft. The temporary dump is never uploaded. CI also injects transaction failures at all four boundaries and tests an encrypted restore in a second disposable database with synthetic Auth identities and linked evidence. See the [recovery scope and limitations](STAGING-AND-RECOVERY.md#3-recovery-objectives-and-backup-procedure). Hosted recovery remains unverified.

For production, the owner must verify the latest successful backup and restore options in the provider dashboard, or arrange an approved encrypted logical backup with the provider's documented tools. Account for database data, auth, storage objects, roles, private configuration and other applications sharing the project. Do not place backups or secrets in GitHub, chat, or public artifacts. Test the authorized restore in a separate isolated environment, record the recovery point and expected data-loss window, and do not restore over production as a test. A missing or unverified backup blocks production migration. No paid service, new cloud resource or migration is authorized by this document.

The baseline-only bootstrap switch is for a fresh dedicated local rehearsal only, never a hosted or existing database.

## Pages release packaging and cutover

Prefer preserving the existing Pages project and its URL. Cloudflare documents manual Wrangler uploads to an existing Git-integrated project after pausing automatic production and preview deployments. See [Git integration](https://developers.cloudflare.com/pages/configuration/git-integration/) and [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/). Do not delete a project to replace its repository. Confirm the current dashboard capabilities and get separate approval before changing Git integration, branch controls, or uploading anything. Keep the previous successful deployment and legacy repository as rollback references.

Build from an exact approved clean checkout outside the automatic Pages build environment. Supply only public browser configuration using the operator's private environment configuration. Staging requires SAMAJ_STAGING_PROFILE. Set SAMAJ_RELEASE_TARGET to staging or production and set SAMAJ_EXPECTED_SUPABASE_ORIGIN to the reviewed target and SAMAJ_PRODUCTION_SUPABASE_ORIGIN to the independently verified production origin. The build rejects a staging origin equal to production, missing configuration, mismatched origins, and targeted packaging in automatic Pages builds. Origin comparison does not prove project isolation or verify that a publishable key belongs to the chosen project. Confirm those independently; never copy real users or production credentials into staging.

Run npm run build:release, then python3 -B scripts/verify-pages-release.py. Configured packaging requires a target and restricts the browser connection policy to the approved backend and the site itself. The offline check validates first-party source bytes and executable flags against Git, dependency checksums, licenses, notice files, legal download links, the connection policy, asset names and conservative Pages Free-plan limits (20,000 files, 25 MiB per asset). Record the commit and inventory digest privately; distribute only the matching release directory after approval. CI verifies a credential-free artifact, not a configured hosted deployment. A separate staging project and staging database must be approved and verified first. Non-main automatic Pages builds remain disabled by the source guard. No command here uploads a site.

## Local browser acceptance

The local-backend CI job builds against a disposable loopback Supabase stack and blocks external HTTP origins in Chromium. It checks empty states, retry, withdrawn and invalid articles, six-topic navigation and the signed-out editor screen. It then inserts two authored test documents in the empty local database. The ordinary publication trigger, RLS and PostgREST serve the populated views. The browser exercises article claims, uncertainty labels, the curated timeline, two consecutive topic snapshots, Radar, Opportunity filters, Future Watch, Ask with linked sources, event withdrawal, keyboard focus, history and narrow screens down to 320 CSS pixels. A synthetic Auth user signs in before and after a local editor grant. Signing out clears the private draft view. The fixtures use a reserved .invalid origin and never enter the frontend bundle.

A hosted integration, a physical device and a screen reader require separate acceptance.
