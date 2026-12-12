# Samaj AI architecture

This document describes the code structure and intended data flow. It is not a deployment record or a guarantee that a particular hosted environment is currently operational.

## Web application

The frontend is a React, TypeScript and Vite application. It reads eligible published news data from Supabase and presents topic pages, subtopics, article details, source links and search.

The six topic identifiers are:

- `commodities`
- `ai-technology`
- `companies-jobs`
- `education-skills`
- `economy-finance`
- `countries-trade`

A story may be associated with multiple topics. Dynamic subtopics and relationships are optional and should be shown only when supported by the retained evidence.

## Collection and analysis

The Supabase Edge Functions separate source collection from article analysis:

1. Collection reads configured RSS/Atom feeds, normalizes source URLs and dates, filters irrelevant items and records source provenance.
2. Analysis selects eligible records, retrieves bounded supporting material and sends structured evidence to the analysis Worker.
3. The Worker proposes claims, topics, entities and optional relationships. Model output is treated as untrusted input.
4. Deterministic checks validate evidence references, quantities, attribution, language structure and other required constraints.
5. The database publication rules provide a separate enforcement layer. Failed or unsupported items should remain unpublished.

The exact feeds, provider bindings, secrets, schedules and deployment configuration must be set by each self-hosting operator. No production secret or account configuration belongs in this repository.

## Evidence model

Claims should retain the supporting source, exact excerpt, URL, publisher and provenance metadata. A primary document can support an attributed statement by its issuing organization; it does not automatically verify every third-party claim in that document. Different domains alone do not prove independent corroboration.

The system distinguishes attributed reporting, corroborated facts, analysis and hypotheses. Relationships should reference supported claims, explain uncertainty and avoid presenting correlation as causation. If evidence is insufficient, the system should withhold the claim or connection rather than invent a result.

Automated validation improves consistency but is not independent human fact-checking. Gujarati translation and model-generated explanations can still contain errors.

## Database and access control

Supabase stores news records, source metadata, evidence, topic/subtopic relationships, history and processing state. Public clients should receive only eligible published content through appropriately restricted database policies and functions.

Public browser roles have explicit column grants on articles and sources alongside row policies. Selecting every column is unsupported. Editorial RPCs check membership, and an edit or changed review notes invalidate the previous automated receipt on a draft. The editor reload clears an open record when it is no longer returned. Private processing logs, leases, credentials and administrative operations must remain inaccessible to anonymous clients. Keep service-role credentials exclusively in trusted server-side secret storage. Review row-level security policies and every migration before applying changes to any environment.

## Worker and shared validation

The analysis Worker uses Cloudflare Workers AI for structured analysis and translation. Shared deterministic validation logic is maintained in both the Worker and Edge Function source trees; tests help detect drift between them.

Model identifiers and provider availability can change. Operators should review current provider documentation, supported models, quotas and pricing before deployment.

## Testing and development boundaries

The repository includes unit, database and production-oriented regression tests. Database tests are intended to run against isolated local fixtures. A passing local suite does not prove that external provider credentials, scheduled jobs, security policies or a deployed environment are configured correctly.

Do not run destructive migrations, production tests or deployment commands without a separate reviewed change plan and explicit authorization from the owner of the target environment.

## Scope boundaries

This repository does not grant access to any hosted Supabase project, Cloudflare account, Worker secrets, private datasets, publisher licenses or third-party services. It also does not relicense external dependencies, news articles, fonts, trademarks or AI models.

## Topic version comparisons

The topic page compares two consecutive retained, public topic snapshots. The browser does not generate additional news or use a model to infer changes. It reports newly included or revised evidence notes, with their original source timestamps and HTTPS source links. Missing notes are not retractions; the snapshot window is bounded. An invalid, missing, or nonconsecutive snapshot pair produces an unavailable state. The existing unique published event-key constraint is preserved: this is not yet a multi-event story cluster or a complete developing-event timeline. A future story model must keep distinct events, evidence and retractions separately represented.

## Curated developing stories

The new story tables represent reviewed links between distinct published articles, separate from event deduplication. Each anchor and member references an existing claim-evidence record through a composite foreign key. Only trusted service operators may write. A story is draft by default; the public invoker RPC returns bounded timelines using existing article/evidence RLS and the story publication state. Withdrawing a member hides that member; withdrawing the anchor hides the story. A relation label is an editorial classification, not proof of causality. No automatic grouping, seeded stories, new schedules, AI calls or production migration are included. A reviewed operator workflow and independent evidence assessment are needed before populating real stories.

### Automatic candidate discovery (review only)

A private service-role RPC suggests older published articles for a selected published article only when they share an exact stored claim, quote and evidence source, overlap in topic, pass the existing evidence gate, and fall within a 30-day window. Duplicate event keys and fingerprints, existing memberships and archived anchors are excluded. The function is read-only, capped at 20 suggestions and unavailable to anonymous and authenticated browser roles. It neither creates memberships nor publishes stories. Shared evidence does not establish a follow-up or correction: a trusted operator must review the relationship and choose its classification. This conservative first pass intentionally misses relationships without shared evidence. No scheduled execution or AI calls are added.

## World Radar

The radar route reads at most two visible topic snapshots for each of the six fixed topics through existing RLS-protected APIs. It shows the latest retained evidence note and its original source time, the snapshot creation time, and the count of added/revised notes only when consecutive snapshots are comparable. Snapshots older than 48 hours are labeled by age, not interpreted as a broken collector or unchanged world. Empty, invalid and unavailable data are distinct states. Per-topic errors remain isolated and old radar content is cleared during refresh rather than displayed after a failed retrieval. No new AI calls, source scraping, database migration or numerical risk ranking are introduced. The radar is not comprehensive global coverage or a live market feed.

## News Chain Reaction

The article page presents only existing stored relationship records for primary-document or corroborated published articles. Each displayed edge must use known entities, an allowed relationship kind and at least two distinct claim indices, each with matching stored evidence and a safe HTTPS source link. Analysis and hypotheses are labeled separately from attributed reporting. No transitive edge, causal conclusion, predicted price, generated news or new inference is introduced. This is a presentation-time consistency guard, not independent validation of causal claims or a replacement for the publication gate.

## Future Watch

A curated date-only calendar references an existing published article and primary attributed claim evidence. The record is draft by default. Public invoker RLS requires the exact ISO date in the retained source quote, eligible published evidence, an approved state and an upcoming date within 90 days in IST. The public RPC returns at most 50 entries. Withdrawing the calendar row or article hides it. Exact date matching is intentionally conservative and does not prove that a date represents an upcoming event; a trusted operator must review the announcement and changes. No event extraction, automatic publication, external calendar ingestion, seeded events, new schedules or AI calls are added. The initial calendar may remain empty until reviewed announcements are entered.

## Opportunity Radar

The route reads at most 30 recent publicly visible evidence-gated articles in technology, employment and education, using existing article and claim-evidence RLS. It extracts neutral category mentions only when a controlled English term appears in both a retained claim and its matching evidence quote. Each signal links to its original article and source, and includes the source timestamp. The 30-day window and result cap are deliberate; this is not a comprehensive opportunity index or job board. Negative reports such as layoffs may appear as employment signals, not positive opportunities. No job availability, eligibility, demand, financial return, or future outcome is inferred. No new AI calls, migration, schedules, or external application links are introduced. Keyword matching is a conservative heuristic, not semantic verification; it may miss relevant news or include context-only mentions.

## Truth vs Claim

The article detail groups retained evidence by claim index and exact stored claim text and kind. It labels attributed reporting separately from stored confirmed claims with at least two distinct independent origin groups, and withholds unsupported claims from this panel. Unknown, legacy or disputed article states are never upgraded. Source links must be HTTPS without embedded credentials, and stored check timestamps must be valid and not future-dated. The existing article query already selects its claim-evidence records; no new endpoint or privileges are introduced. This presentation consistency check relies on the existing publication gate and stored provenance; it is not independent source verification or a fact-check service. No evidence absence is labeled false. Existing publisher notices remain visible for displayed source records.

## Ask Samaj AI (retrieval-only beta)

The Ask route accepts up to 120 characters, extracts one to three distinct topic terms after removing common question words, and sends only those terms to the existing public search RPC. It intersects bounded result sets and fetches at most six public article records. At most three matching reports are returned with existing Gujarati summaries, original dates and claim-level source links checked by the Truth vs Claim helper. It does not generate answers, execute user instructions, search the web, infer facts, or use private data. Matching is exact normalized-token retrieval and is not semantic search; full questions, inflections and missing corpus coverage can produce no results. The page does not persist question history, but query terms are sent to the API and provider logs may retain them. On a visibility change or periodic refresh, it rechecks only the article IDs already displayed and discards withdrawn results without repeating the search. It clears results on a new request or cancellation and distinguishes unavailable data from no matches. No new AI endpoint, model costs, database changes or credentials are introduced. A future generative Q&A service requires separately reviewed grounding, abuse controls, rate limits, privacy, and cost controls before enabling.

## Beta integration boundary

The main page discards superseded API responses and clears old article and topic content when refreshing. Status requests are cancelled when replaced. The fresh local stack CI exercises the public beta REST routes as well as the SQL-level policies, and checks private RPC and ordinary authenticated write denial. This is not a live-hosted security audit or real-data browser test.
