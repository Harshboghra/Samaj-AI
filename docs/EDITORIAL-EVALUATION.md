# Gujarati editorial evaluation

Use only authored synthetic fixtures for automated regression. All URLs in the evaluation cases are reserved examples. No fixture represents reporting about an actual event. Run the following from the repository root after the locked install.

```sh
node --test tests/editorial-evaluation.test.mjs tests/worker.integration.test.mjs
npm test
npm run test:db
```

The [synthetic case set](../tests/editorial-evaluation.test.mjs) includes the English source passage, a Gujarati reference headline and summary, and controlled mutations. Record each case ID and result for the exact commit. Keep model output out of the reference set. Include [Worker tests](../tests/worker.integration.test.mjs) for the multi-step path with fixed mock responses, and the local backend CI job for the publication trigger, real Auth, withdrawal and foreign keys.

| Cases | Automated expectation | Additional editorial check |
| --- | --- | --- |
| ED01–02 | The reference preserves the name, 24 seats, price and date. A number changed only in the headline fails. | Translate without seeing the reference, then compare subject, tense, negation, scope and attribution. |
| ED03–05 | Reject swapped ISO dates, impossible days, changed currency or sign and partial entity matches. | Check natural-language dates, locales, units, transliteration, namesakes, magnitudes and ranges. |
| ED06–08 | Reject invented passages, repeated citations and shared-origin confirmation. A primary claim stays attributed. | Trace every statement to its passage and verify independent reporting, legal rights and provenance. Separate outlets can syndicate the same material. |
| ED09–10 | Hold conflicts. Canonical URL, same-source fingerprint, distinct revision and same-URL correction follow different paths. | Compare near duplicates for common origin, material changes and correction notices. Different URLs or fingerprints alone cannot establish novelty or independence. |
| ED11–13 | Withdrawn answers disappear. Provider failure, budget and evidence decisions remain distinct. An evidence dependency is held for review. | Check visible corrections, downstream links, stale summaries, quotation context and whether a withheld answer leaks an old claim. |

## Human acceptance protocol

1. An authorized Gujarati editor selects rights-cleared material across all six topics and keeps the sample private. Include primary announcements, independent reports, syndication, contradictions, corrections, retractions and unsupported prompts. Record document identifiers, exact passages, usage permissions and relevant dates. Do not send source text to a model before approval.
2. Freeze the candidate, model, prompts, translator, retrieval inputs and thresholds. Keep evaluation examples separate from tuning examples. Two fluent reviewers independently compare each headline and factual sentence with the selected evidence. Mark supported, contradicted, unsupported, ambiguous or omitted. Score meaning, Gujarati readability, uncertainty, numerals, names, dates, currency and attribution separately. Record why an abstention is appropriate.
3. Adjudicate disagreements with a reviewer who can inspect the originals. Any unsupported material fact, reversed meaning, wrong quantity, hidden conflict, false independence or resurfaced retraction blocks the affected item. Correct the cause, add a synthetic regression and re-evaluate. Never substitute a passing mock audit for human review.
4. Report the sample design, unique documents, evaluated claims, case counts by topic, unsupported claims over all factual claims, exact field matches over eligible fields, missed and false duplicate decisions over labelled pairs, abstentions and reviewer agreement. Keep declined or unavailable examples visible in denominators. Set acceptance thresholds with the editorial owner before scoring. Require a dated sign-off for each approved release.

| Build and model | Case and source IDs | Claim and passage | Language and fields | Independence and duplicates | Reviewer decisions | Action and retest |
| --- | --- | --- | --- | --- | --- | --- |
| Record privately | Record privately | Reference by ID | Pass, fail or uncertain | Explain evidence | Record both and adjudicate | Hold, correct or approve |

The automated suite tests deterministic invariants. It cannot estimate a live model's accuracy, certify translation quality or prove that two organizations report independently. Keep automated publication off while these conditions remain open.
