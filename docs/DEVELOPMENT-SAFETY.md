# Development safety and release gates

Use a feature or security branch and a draft pull request. Never put a production key, private report, unpublished news, or real database export on any branch in a public repository. A CI failure does not erase an already pushed secret.

## Local preflight

Use the isolated local stack described in [self-hosting](SELF-HOSTING-ISOLATION.md). Use only its own public frontend key and URL; do not copy hosted operator settings. Do not enable scheduled external work until an isolated destination is verified. Stage reviewed changes, update the source manifest for new files, and run:

```sh
python3 -B scripts/check_public_tree.py --staged
npm test
npm run test:db
npm run typecheck
npm run build
```

The tree check rejects even explicitly excluded private files, unknown paths, non-UTF-8 files, unsupported Git entries and limited secret indicators. It is not a comprehensive scanner or a substitute for review. The Vite configuration rejects unreviewed VITE_ variables and disallows server-role keys in the browser key setting. It allows a build with neither frontend variable for credential-free CI. These checks do not replace server-side authorization, RLS, or key rotation.

## Required owner settings (not applied by this document)

Protect main with a branch ruleset: require a pull request, successful source-safety, verify, local-backend and clean-source checks; disable force pushes and deletions. Use review requirements appropriate to the maintainer team. Enable private vulnerability reporting and secret scanning/push protection if available. Keep repository and provider access least-privileged, and require MFA on maintainer accounts.

CI uses read-only repository permissions, pinned actions and checkouts without persisted credentials. Dependency audits can fail closed when vulnerabilities or registry errors occur. Investigate failures instead of bypassing them.

## Deployment boundary

The production deployment is a separate operation requiring an approved rollout and rollback plan. Non-main Pages builds are rejected until a separately configured isolated preview is reviewed. CI and feature branches must not receive production credentials. A preview should use its own database, Auth users and Worker; production data and secret values must never be copied into it. Before any production change, verify live RLS and function grants, authentication, published-only read access, scheduling, backups, and the current deployment and rollback path. Do not run destructive commands on production.

## Current release candidate

All ten development milestones are included in the consolidated candidate. The deployment checklist links each milestone to its acceptance tests. [Release requirements](RELEASE-REQUIREMENTS.md)
