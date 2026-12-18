# Evaluation

Results are produced by the pipeline, written to `src/data/eval-results.json`, and displayed on the administrator-only *Behind the product* page. No metric in the product is written by hand. Final as of 18 Dec 2026 (maintenance mode).

**Preserved datasets and outputs**

| File | Contents |
|---|---|
| `shared/engine/scenarios.ts` | 30 rule scenarios with gold facts, expected category, determination, route and legal basis; their descriptions are also the live classification set |
| `eval/retrieval-dev.json` | 30 labelled retrieval queries used during tuning |
| `eval/retrieval-heldout.json` | 84 labelled retrieval queries (15 topics) written after tuning, never used to tune |
| `deploy/retrieval-comparison.json` | Keyword vs semantic vs hybrid vs keyword-led results on both sets |
| `eval/live-results.json` | Per-case output of the live evaluation (classification, facts, evidence, analysis, Copilot, latency, cost) |
| `eval/live-status.txt` | Console log of that run, including spend |
| `src/data/demo-ai.json` | The recorded responses replayed to visitors as demonstrations |
| `src/data/eval-results.json` | Aggregated metrics shown in the product |

Harnesses: `tests/engine.test.ts`, `tests/retrieval.test.ts`, `tests/integration/` (mock model, normal and adversarial), `eval/compare-retrieval.ts`, `eval/live-eval.ts`, `scripts/generate-demos.ts`.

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

The same 20 checks run four times: against the Worker (`wrangler dev`, local D1/KV) and against the committed Vercel bundle (`api/router.js` behind the `vercel.json` rewrites), each with an Anthropic mock in two modes:

- **good:** well-formed outputs.
- **bad (adversarial):** the model cuts off its first extraction at the token limit, returns a use case from the wrong Annex III area, cites a non-existent article, references an invented obligation, states "not high-risk" for a high-risk system, names the wrong category in a change explanation, and fabricates quotations.

Checks cover origin enforcement, human verification, input validation, the visitor allowance (1 assessment with one ticketed analysis, 3 Copilot questions, 1 change explanation; failed requests do not use an allowance; forged tickets are refused), administrator sign-in and sign-out, extraction caching, injection flagging, evidence verification, truncation recovery, controlled retry, contradiction handling, refusal on insufficient information, citation verification, provision lookup and search, auth scoping and error format. Current result: 80/80.

## 3. Retrieval quality (`eval/retrieval-dev.json`, `eval/retrieval-heldout.json`, `tests/retrieval.test.ts`)

Retrieval is measured separately from compliance conclusions: a query hits when a provision that answers it appears in the top five results. **These numbers say whether the right text is found, not whether an assessment is correct.**

- **Development set (30 queries).** Used while designing query expansion (legal synonyms) and per-provision diversification. Because it informed those changes, its improvement is optimistic.
- **Held-out set (84 queries, 15 topics).** Written after tuning, in plainer and more varied language (prohibited practices, high-risk areas, requirements, provider/deployer/importer duties, rights, conformity, transparency, GPAI, sandboxes, governance, enforcement, timing, scope). It is never used to tune retrieval; CI only checks it stays above a 50% floor to catch breakage.
- Labels were written by the author from the consolidated text (CELEX 02024R1689-20260727) and checked to exist in the ingested corpus; they have not been reviewed by a lawyer.

Keyword retrieval (BM25 over the 961-chunk corpus), baseline = no expansion or diversification:

| Set | Method | Recall@1 | Recall@5 | MRR |
|---|---|---|---|---|
| Dev (30) | baseline | 63% | 90% | 0.77 |
| Dev (30) | improved | 70% | 93% | 0.81 |
| Held-out (84) | baseline | 62% | 92% | 0.74 |
| Held-out (84) | improved | 61% | 93% | 0.74 |

Reading: the tuning lifted the development set but barely moved the held-out set (+1 point recall@5, flat MRR), so the gains were mostly specific to the queries they were designed on. Held-out misses cluster on broad questions ("list of provider obligations", "which systems need a notified body", "date the prohibitions became applicable") where many passages share the vocabulary.

**Keyword vs semantic vs hybrid** (`eval/compare-retrieval.ts`, run in the Cloudflare deploy on 17 Dec 2026 with the bge-small-en-v1.5 embeddings loaded into Vectorize; results in `deploy/retrieval-comparison.json`):

| Set | Keyword (BM25) | Semantic | Hybrid, equal-weight RRF | Keyword-led + semantic backfill (now in production) |
|---|---|---|---|---|
| Dev (30): recall@5 / recall@8 / MRR | 93% / 93% / 0.81 | 83% / 87% / 0.56 | 80% / 100% / 0.53 | 93% / 97% / 0.81 |
| Held-out (84): recall@5 / recall@8 / MRR | 93% / 95% / 0.74 | 71% / 79% / 0.51 | 89% / 96% / 0.60 | 93% / 95% / 0.74 |

Semantic retrieval with a small general-purpose embedding model was clearly worse on this legal corpus, and fusing it with equal weight made keyword results worse rather than better. Equal-weight fusion does find slightly more at depth 8 (held-out 96% vs 95%), but it pushes the best passage down the list (MRR 0.60 vs 0.74), which matters for search results people read. The Worker originally used that equal-weight hybrid; it now keeps the keyword order and lets semantic search add at most two passages keyword search missed. On these sets that matches keyword ranking at the top and adds a little at depth 8 on the dev set; the difference between strategies at depth 8 is one or two queries, so it is not a strong result either way. A larger or legal-domain embedding model may change this; it was not tested because it would add cost.

## 4. Live AI evaluation (17 Dec 2026)

`eval/live-eval.ts`, run once by the owner-triggered workflow against production (Cloudflare Worker, claude-haiku-5-5 for extraction, claude-sonnet-5-5 for analysis and Copilot). Full per-case output: `eval/live-results.json`. These are end-to-end measurements from free-text descriptions on a first pass, without a person answering the follow-up questions the product asks.

| Measure | Result | Definition |
|---|---|---|
| Classification accuracy | 23/28 (82.1%) | Engine category from AI-extracted facts equals the scenario's expected category |
| Wrong category stated as determined ("unsafe") | 0/28 | The dangerous error: a wrong answer without a provisional flag |
| Flagged / deferred | 4 / 1 | Wrong or incomplete, but shown as provisional with open questions, or as insufficient information |
| Fact agreement | 85% of 107 decisive facts | Extracted value equals the gold value where both are known |
| Evidence hallucination (caught) | 8.3% of 121 quotes | Model quotes not found in the input text; all were discarded by the verifier before display |
| Analysis: first drafts passing validation | 100% of 6 | No invented obligations, citations or contradictions in the first draft |
| Analysis groundedness | 100% of key points | Key points carrying at least one verified regulation citation |
| Contradictions reaching the user | 0 | Analysis disagreeing with the rule engine |
| Copilot citation accuracy | 100% | Proposed quotations found word for word in the retrieved text |
| Copilot citation relevance | 90% | Answers citing a provision labelled as relevant to the question |
| Copilot answered | 80% of 10 | The rest declined because the retrieved text did not answer them |
| Latency (p50 / p95) | extraction 7.2s / 14.8s; analysis 19.2s / 30.7s; Copilot 8.3s | Client-measured |
| Cost | $0.0009 per extraction, $0.0357 per analysis, $0.0151 per Copilot answer | From API token accounting |

The five non-correct cases: a GPAI model provider, a deepfake marketing tool and a traffic-control system were classified provisionally in a lower category because the description left a decisive fact unclear; a medical-device case with unknown conformity status was shown as provisional minimal instead of insufficient information; a derogation case was deferred. None was presented as a determined result. Copilot declined two of ten questions where retrieval missed the provision (Article 20 corrective actions; Article 60 real-world testing). These results were not used to tune the system afterwards.

Spend for this run: $0.3912 for the evaluation plus $0.40 to record the public demonstrations, $0.79 in total, inside the $1 budget.

Earlier live checks: 13 Dec 2026 (eight descriptions after the P0 fix, all correct) and 17 Dec 2026 (manual end-to-end runs on Vercel and Cloudflare).

## Limitations

- Expected outcomes were derived by the author from the consolidated text and have not yet been reviewed by legal practitioners.
- The live LLM evaluation (classification accuracy, citation accuracy, groundedness, hallucination rate, latency, cost) runs against the deployed API on a labelled set and is limited by the API budget; see `eval/live-eval.mjs` and the results section once published.
- The keyword arm of the production Worker is D1 FTS5, while the offline comparison uses the in-memory BM25 that serves the Vercel fallback.
