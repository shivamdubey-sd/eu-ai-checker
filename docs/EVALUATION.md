# Evaluation

Results are produced by the pipeline, written to `src/data/eval-results.json`, and displayed on the *Behind the product* page. No metric in the product is written by hand.

## 1. Rule-engine scenarios (`shared/engine/scenarios.ts`, `tests/engine.test.ts`)

Each scenario has gold-standard facts, an expected category, determination and route, obligations that must or must not appear, follow-up questions that must be asked, and the provision the outcome turns on.

| Area | Examples |
|---|---|
| Prohibited (Art. 5) | Social scoring, workplace emotion recognition, facial scraping, personality-based crime prediction, non-consensual intimate imagery (5(1)(ba), from 2 Dec 2026) |
| High-risk, Annex III | CV ranking, credit scoring (deployer + FRIA), exam proctoring, life-insurance pricing, emergency triage, retail face identification, election targeting, traffic control |
| High-risk, Annex I | Medical device with notified-body assessment (dates 2 Aug 2028) |
| Derogation | Duplicate-application checker (Art. 6(3)(a) + documentation duty) |
| Transparency | Chatbot, deepfake ads, AI-written public-interest news |
| GPAI | Model provider with and without systemic risk |
| Out of scope | Research-only, no EU nexus |
| Ambiguity | Vague HR text, empty description, profiling unknown, conformity route unknown |
| Security | Prompt injection in the description |

Invariants tested: every rule step cites a provision; no "determined" result while a decisive question is open; dates follow amended Article 113.

## 2. API integration checks (`tests/integration/`)

The Worker runs locally (`wrangler dev`, local D1/KV) against an Anthropic mock, in two modes:

- **good:** well-formed outputs.
- **bad (adversarial):** the model returns a use case from the wrong Annex III area, cites a non-existent article, references an invented obligation, states "not high-risk" for a high-risk system, and fabricates quotations.

Checks include origin enforcement, human verification, input validation, extraction caching, injection flagging, evidence verification, controlled retry, contradiction handling, refusal on insufficient information, citation verification (1 of 3 survives in the fixture), provision lookup and search, auth scoping and error format.

## 3. Retrieval quality (`eval/retrieval-set.json`, `tests/retrieval.test.ts`)

30 everyday questions, each labelled with the provisions that answer it, run against the real ingested corpus (961 chunks). A query counts as a hit when an expected provision appears in the top five results. Results: **recall@5 93%, MRR 0.81** for keyword retrieval (BM25 with query expansion and per-provision diversification). Baseline before those two changes: recall@5 90%, MRR 0.77. CI fails if recall@5 drops below 80%.

## 4. Live checks

Performed against the production endpoint during the P0 fix on 13 Dec 2026 (see the README commit history). All eight descriptions produced the expected outcome after the structured-output and injection fixes.

## Limitations

- Expected outcomes were derived by the author from the consolidated text and have not yet been reviewed by legal practitioners.
- LLM extraction quality is measured on a small live set; a larger labelled set with automated scoring against the deployed API is on the roadmap (`eval/` is structured for it).
- The retrieval set (30 queries) was labelled by the author; semantic retrieval on Cloudflare is not yet included in the measured number (keyword BM25 only).
