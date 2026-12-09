# Samaj AI 2.0 beta rollout (plan, not authorization)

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
- Confirm database backup and restore readiness, review additive migration SQL and dependency order; use only the approved migration and environment. Do not run fresh bootstrap on production.
- Keep existing Supabase keys and project if secure; use separate staging resources. Store deployment credentials only in the designated secret store.
- Approve the exact release, schema change and deployment separately. Apply reviewed additive migrations before enabling dependent UI, then deploy and verify public reading, editor login, publication jobs and evidence access. Roll back frontend to the last good deployment if checks fail; assess database rollback separately rather than dropping populated tables.
- Do not delete the legacy repository or change its visibility as part of this rollout.

No date or availability guarantee is implied; gates, review and owner authorization determine readiness.

## Additional feature acceptance

The later draft features may be included only after their exact combined commit passes CI and staging acceptance. Verify Future Watch and curated stories on reviewed published records, withdrawn records, and empty databases. Verify Opportunity Radar, Truth vs Claim and the retrieval-only Ask page using public data, failure and no-match states. Do not represent Ask as generative question answering. Before enabling any future AI Q&A endpoint, require a separate security, privacy, grounding and cost review.

## Integration audit checkpoint

The combined feature branch has a passing CI receipt before the audit changes. The next audit commit must pass again. Local REST smoke checks cover the exact Radar, Opportunity, story and calendar API shapes on a fresh isolated database, including denied private candidate RPC and ordinary authenticated writes. These tests do not prove hosted REST configuration or real-data browser rendering. The main route cancels superseded requests and clears stale content while revalidating; browser navigation, slow network, mobile layout, and real evidence remain staging acceptance items. Do not treat this as a release approval.
