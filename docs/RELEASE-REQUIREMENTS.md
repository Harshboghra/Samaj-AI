# Release requirements

Samaj AI source is intended for GPL-3.0 distribution after maintainer review. The source archive is not a repository visibility change.

Before distributing, review first-party copyright ownership and contributor permissions, publisher content and branding rights, dependency notices, and current security advisories. See [third-party notices](../THIRD_PARTY_NOTICES.md) and [dependency review](DEPENDENCY-LICENSE-AUDIT.md). Do not distribute optional native binaries with unresolved notices.

Use isolated operator-owned resources; see [local self-hosting](SELF-HOSTING-ISOLATION.md). Run all CI jobs and verify the exact source and build, including corresponding source downloads. Do not publish private provider data, credentials, operational reports, Git history or build logs. A source-export guard checks an explicit path manifest and limited indicators; this is not a replacement for comprehensive security, provenance or legal review. Review each added or renamed path before updating the manifest. Keep approval and audit evidence separately from the distribution.

Build with `npm run build:release` in a clean reviewed checkout. No publication or provider deployment is performed by this command.

Run `python3 -B scripts/rehearse_source.py` to verify a disposable one-commit snapshot of the approved tree. Add `--verify-build` on a connected development machine with Node, Deno and Python to run install, unit/database tests, typecheck, release build and Edge runtime checks in that snapshot. The script has no push or publication operation and removes its temporary repository at completion. A successful rehearsal does not sanitize this repository's historical Git objects or establish ownership.

## Samaj AI 2.0 candidate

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

### Deployment checklist

- [ ] Record the approved candidate commit and CI run. Confirm the merge result is the reviewed tree and repeat version-sensitive dependency checks.
- [ ] Confirm first-party rights, publisher permissions, attributions, dependency notices and the set of binaries being distributed. Validate the GPL license, legal page, corresponding source and checksums in the exact configured release directory.
- [ ] Identify dedicated staging resources and owners. Independently verify Pages, Worker, Supabase origin, auth settings, allowed secrets and resource limits. Keep automatic previews isolated.
- [ ] Verify an encrypted backup and rehearse restoration independently. On a pre-beta schema, review the two feature migrations and the subsequent independent-evidence migration in order. On a partially upgraded schema, compare the applied versions first. The evidence migration strengthens future publication decisions and updates no article rows. Review existing confirmed articles against their stored evidence before cutover. Query or fragment variants of one document path count once.
- [ ] In approved staging, check published and retracted articles, editor and anonymous roles, scheduler timing in IST, provider-denied requests, mobile keyboard and screen reader behavior. Obtain editorial acceptance with real licensed material.
- [ ] Record rollback owner, compatible prior frontend and schema, recovery point, and error thresholds. Verify a prior artifact and its matching source can be restored. Obtain explicit owner approval before merging, changing provider settings, enabling jobs or deploying.
