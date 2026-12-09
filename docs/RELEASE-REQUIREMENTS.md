# Release requirements

Samaj AI source is intended for GPL-3.0 distribution after maintainer review. The source archive is not a repository visibility change.

Before distributing, review first-party copyright ownership and contributor permissions, publisher content and branding rights, dependency notices, and current security advisories. See [third-party notices](../THIRD_PARTY_NOTICES.md) and [dependency review](DEPENDENCY-LICENSE-AUDIT.md). Do not distribute optional native binaries with unresolved notices.

Use isolated operator-owned resources; see [local self-hosting](SELF-HOSTING-ISOLATION.md). Run all CI jobs and verify the exact source and build, including corresponding source downloads. Do not publish private provider data, credentials, operational reports, Git history or build logs. A source-export guard checks an explicit path manifest and limited indicators; this is not a replacement for comprehensive security, provenance or legal review. Review each added or renamed path before updating the manifest. Keep approval and audit evidence separately from the distribution.

Build with `npm run build:release` in a clean reviewed checkout. No publication or provider deployment is performed by this command.

Run `python3 -B scripts/rehearse_source.py` to verify a disposable one-commit snapshot of the approved tree. Add `--verify-build` on a connected development machine with Node, Deno and Python to run install, unit/database tests, typecheck, release build and Edge runtime checks in that snapshot. The script has no push or publication operation and removes its temporary repository at completion. A successful rehearsal does not sanitize this repository's historical Git objects or establish ownership.
