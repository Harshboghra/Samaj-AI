# Contributing to Samaj AI

Thank you for considering a contribution.

## Before opening a pull request

1. Open an issue to discuss substantial changes to ingestion, evidence validation, publication gates, database schema, or deployment behavior.
2. Keep changes focused and explain the user-visible or operational reason.
3. Never include credentials, private production data, unpublished news, or database exports.
4. Preserve the evidence-first design: model output is untrusted, unsupported claims must remain unpublished, and automated quality checks must not be described as independent fact verification.
5. Do not weaken row-level security, service-role boundaries, token authentication, publication triggers, or evidence provenance checks to make a test pass.

## Local development

Use a feature branch and the [development safety guide](docs/DEVELOPMENT-SAFETY.md). Run the staged public-tree check before committing; CI cannot prevent a secret that has already been pushed from becoming public.

- Use Node.js 20 or later.
- Copy `.env.example` to `.env.local` and fill only the frontend-safe Supabase URL and publishable key.
- Install dependencies with `npm ci`.
- Run `npm test`, `npm run test:db`, `npm run typecheck`, and `npm run build`.
- Database tests use isolated PGlite fixtures; do not point test commands at the production database.

## Database and Worker changes

- Review every migration for destructive operations, access-policy changes, and compatibility with existing production data.
- Do not apply migrations to production as part of a pull request.
- Keep `worker/news-ai/intelligence.js` and `supabase/functions/_shared/intelligence.js` behavior aligned; the test suite checks shared deterministic rules.
- Document required Worker bindings and Edge Function secrets by variable name only. Never commit their values.

## Pull requests

Describe the problem, the approach, security implications, migration/deployment steps, and test results. Include screenshots only when UI behavior changes. A passing test suite does not by itself prove that production deployment is safe.

By submitting a contribution, you agree that it is offered under the repository's GNU General Public License version 3.0, subject to your right to contribute it.
