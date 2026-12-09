# Samaj AI — Gujarati Global News Intelligence

Samaj AI is an experimental Gujarati-language news intelligence application. It organizes current affairs into six topics and presents source-linked explanations, evidence context and optional connections in simple Gujarati.

**License:** GNU General Public License v3.0. See [LICENSE](LICENSE). This license applies only to first-party material the project maintainers are entitled to license. Dependencies, publisher content, fonts, trademarks, AI models and external services retain their own terms.

**Project status:** This repository contains the public open-source development source. It is not a hosted service or a promise of production availability. The production deployment, if any, is operated separately from this source repository.

## Topics

- Gold, silver and commodities
- AI and technology
- Big companies, jobs and layoffs
- Education and future skills
- Global economy, dollar and finance
- Countries, trade and major decisions

Stories may belong to more than one topic. Subtopics and connections are intended to be evidence-grounded rather than fixed demo content.

## Technology

- React, TypeScript and Vite for the web application
- Supabase for persistence, access control, database functions and scheduled processing
- Supabase Edge Functions for collection and analysis orchestration
- Cloudflare Workers AI for assisted analysis and translation

See [architecture](ARCHITECTURE.md) for the implemented design and known limitations.

## Local frontend setup

See [development safety and release gates](docs/DEVELOPMENT-SAFETY.md) before starting work.

Requirements: Node.js 20.19 or later and npm.

```sh
npm ci
cp .env.example .env.local
# Set the two public Supabase values in .env.local
npm test
npm run test:db
npm run typecheck
npm run build
npm run dev
```

The frontend requires:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

Only a Supabase publishable/anonymous key belongs in browser configuration. Never put a service-role key, database password, Worker token, Cloudflare API token or AI provider secret in a `VITE_*` variable or commit it to Git.

The database test suite uses isolated local fixtures. Do not configure tests to write to a production database.

## Backend setup

See [isolated self-hosting requirements](docs/SELF-HOSTING-ISOLATION.md), [third-party notice inventory](THIRD_PARTY_NOTICES.md). Use the fresh-project bootstrap to apply the historical migrations in their tested order.

The backend is not provisioned by the frontend setup commands. A self-hosting operator must independently create and secure their own Supabase and Cloudflare resources, review every SQL migration, configure required secrets in the provider dashboards, and deploy the Edge Functions and Worker.

Do not copy production credentials or connect a development checkout to somebody else's hosted project. Review [SECURITY.md](SECURITY.md), [CONTRIBUTING.md](CONTRIBUTING.md) and the [release requirements](docs/RELEASE-REQUIREMENTS.md) before contributing or deploying.

## Important limitations

- Source attribution and automated quality checks are not proof that every publisher claim is true.
- Coverage depends on the configured feeds and the availability and quality of source documents.
- Historical context is limited to retained records; this is not a comprehensive historical market dataset.
- Connections and impact explanations may be absent when evidence is insufficient. Do not treat hypotheses as verified facts or as investment advice.
- Translation and model-assisted analysis can make mistakes and require ongoing evaluation.
- Running the backend may incur provider charges and requires independent security and operational monitoring.

## Distributing a build

Use Python 3.11 or newer and a clean reviewed checkout. Run `npm ci` and `npm run build:release`. The directory `release/<commit>/` contains the site, full license, third-party notices and source downloads linked from the Gujarati legal page. Keep the source downloads with the matching build. Review [release requirements](docs/RELEASE-REQUIREMENTS.md) before distribution.

## Contributing

Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. Do not submit private data, production exports, secrets or copied publisher content.
