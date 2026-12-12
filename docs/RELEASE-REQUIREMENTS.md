# Release requirements

Samaj AI source is intended for GPL-3.0 distribution after maintainer review. The source archive is not a repository visibility change.

Before distributing, review first-party copyright ownership and contributor permissions, publisher content and branding rights, dependency notices, and current security advisories. See [third-party notices](../THIRD_PARTY_NOTICES.md) and [dependency review](DEPENDENCY-LICENSE-AUDIT.md). Do not distribute optional native binaries with unresolved notices.

Use isolated operator-owned resources; see [local self-hosting](SELF-HOSTING-ISOLATION.md). Run all CI jobs and verify the exact source and build, including corresponding source downloads. Do not publish private provider data, credentials, operational reports, Git history or build logs. A source-export guard checks an explicit path manifest and limited indicators; this is not a replacement for comprehensive security, provenance or legal review. Review each added or renamed path before updating the manifest. Keep approval and audit evidence separately from the distribution.

Build with `npm run build:release` in a clean reviewed checkout, then run `python3 -B scripts/verify-pages-release.py`. These commands work locally without publishing. For a configured build, follow [target selection and cutover](BETA-ROLLOUT.md#pages-release-packaging-and-cutover). A build without public settings is suitable for CI only. Each build needs an unused output directory for that commit.

For repeatable offline source downloads, optionally set `SAMAJ_SOURCE_ARCHIVES` to an absolute directory of previously downloaded upstream archives named `owner-repo-commit.tar.gz`. Use the full commit from [the source manifest](../scripts/browser-source.json). Missing, linked or mismatched files stop packaging. Installation and dependency auditing can still require network access.

Run `python3 -B scripts/rehearse_source.py` to verify a disposable one-commit snapshot of the approved tree. Add `--verify-build` on a connected development machine with Node, Deno and Python to run install, unit/database tests, typecheck, release build and Edge runtime checks in that snapshot. The script has no push or publication operation and removes its temporary repository at completion. A successful rehearsal does not sanitize this repository's historical Git objects or establish ownership.

## Samaj AI 2.0 candidate

Follow the [staging, release and disaster recovery steps](STAGING-AND-RECOVERY.md) and the [Gujarati evaluation protocol](EDITORIAL-EVALUATION.md). Keep the approved public API variables exported through artifact verification. The credential-free CI build uses no target.

Review the combined branch against main. The ten product milestones have the following acceptance points.

| Milestone | Acceptance in the isolated test suite |
| --- | --- |
| 1. Foundation | Six approved topics, published-only reads, editorial access, provider and build isolation |
| 2. Topic changes | Compare consecutive retained versions, distinguish new and revised entries, handle missing evidence |
| 3. Developing stories | Public curated timeline, draft isolation, anchor and member retraction |
| 4. Candidate suggestions | Exact evidence match, duplicate exclusion, private service-only RPC |
| 5. World Radar | Six cards, independently handled errors and dated source links |
| 6. Chain Reaction | Two distinct supported claims per relationship, explicit uncertainty for hypotheses |
| 7. Future Watch | A reviewed announcement with the exact date, a 90-day window, withdrawal and retry |
| 8. Opportunity Radar | Match the mention in both the claim and its evidence, filter by category |
| 9. Truth vs Claim | Keep primary-source claims attributed. Independent confirmation requires distinct documents and origins |
| 10. Ask Samaj AI | Retrieval from published evidence with source dates and links, empty or withdrawn matches withheld |

Run the Node tests, PGlite database suite, and all four GitHub Actions jobs on the candidate. The local-backend job exercises actual PostgreSQL, GoTrue, PostgREST and Chromium. Its synthetic documents and receipts exist only on the disposable runner. The audit of model behavior uses fixed responses and retained quotes. A Gujarati editor must separately assess groundedness, translations, omissions and possible impacts on a rights-cleared sample of real stories before public release.

### Upgrade order and API compatibility

Use the [read-only baseline preflight](../supabase/self-host/beta-preflight.sql) on an authorized pre-beta copy. Confirm all ten flags and review actual definitions, privileges, role inheritance, existing rows and applied versions. A partially upgraded database needs its own comparison because the baseline preflight expects the feature tables to be absent. Use only pending scripts from [migrations](../supabase/migrations) in this order.

| Version | Change | Acceptance |
| --- | --- | --- |
| 20261209072300 | Developing stories and private proposals | Withdrawing an anchor hides the story. Anonymous and ordinary sessions cannot request private proposals. |
| 20261209072400 | Future Watch | A dated event needs a matching retained claim. Retraction hides it. |
| 20261209140000 | Evidence checks | One document with different query parameters counts once. Recheck previously published confirmations separately. |
| 20261212075436 | Public columns, search, editorial changes and collector status | Exercise all browser projections and privileged editor RPCs. A changed draft loses the prior audit. An idle poll leaves the last collection time unchanged. |

Public REST clients must select the fields they need on `news_articles` and `news_sources`. Replace wildcard queries before applying the last migration. Verify published source excerpts are licensed for the intended use. The [frontend service](../src/services/intelligenceApi.ts) shows the supported joins and search parameters. Retest old clients before choosing the rollback build. Never restore broad grants as a rollback shortcut.

An editor decision records a review. Publication still requires the evidence gate and a current quality check. Before reanalysis, identify curated stories and dates linked to the existing evidence. Replacing referenced evidence can be refused by foreign keys. Keep the report withdrawn and have a trusted operator review those links and the corrected material together. Never bypass a constraint to republish.

### Deployment checklist

- [ ] Record the approved candidate commit and CI run. Confirm the merge result is the reviewed tree and repeat version-sensitive dependency checks.
- [ ] Confirm first-party rights, publisher permissions, attributions, dependency notices and the set of binaries being distributed. Validate the GPL license, legal page, corresponding source and checksums in the exact configured release directory.
- [ ] Identify dedicated staging resources and owners. Independently verify Pages, Worker, Supabase origin, auth settings, allowed secrets and resource limits. Keep automatic previews isolated.
- [ ] Verify an encrypted backup and rehearse restoration independently. Rehearse the pending steps above on an isolated copy and confirm the rollback client still works with the restricted columns. Review existing confirmed articles against their stored evidence before cutover.
- [ ] In approved staging, check published and retracted articles, editor and anonymous roles, scheduler timing in IST, provider-denied requests, mobile keyboard and screen reader behavior. Obtain editorial acceptance with real licensed material.
- [ ] Test the deployed staging headers on the homepage, editorial route and legal downloads. Verify the connection policy permits only the approved API origin and the site itself. Check the Worker binding, translation model, authenticated requests, quota handling and scheduled job destinations in isolation.
- [ ] Stop rollout for any private read, withdrawn report still visible after refresh, unsupported factual claim, wrong backend, failed login recovery or unavailable corresponding source. Pause publication and restore the approved compatible artifact under the rollback plan. Escalate database recovery to its owner.
- [ ] Record rollback owner, compatible prior frontend and schema, recovery point, and error thresholds. Verify a prior artifact and its matching source can be restored. Obtain explicit owner approval before merging, changing provider settings, enabling jobs or deploying.
