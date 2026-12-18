# Architecture

Status: feature-complete and in maintenance mode (December 2026). This document describes the system as deployed.

## Principles

1. **Rules decide, models explain.** The regulatory category is computed by deterministic code over confirmed facts. Language models extract facts and write prose; they never set the category.
2. **Every claim is checkable.** Rule steps cite provisions; model quotations must match retrieved regulation text word for word; obligations and actions reference IDs from a fixed library.
3. **Uncertainty is shown, not hidden.** Missing decisive facts produce follow-up questions and a provisional or "insufficient information" result instead of a guess.
4. **Degrade, don't fail.** The rule engine runs in the browser, so the questionnaire, classification, simulator, readiness and reports work without the API.
5. **Zero cost when idle.** Paid model calls happen only when the owner initiates them (or opens live AI to the public for a limited time). Everything else uses free-tier infrastructure.

## Components

| Component | Technology | Responsibility |
|---|---|---|
| Web app | React 19, TypeScript, Tailwind 4, Vite 8, react-router; hosted on Vercel (Hobby) | UI, local workspace (localStorage), hash-chained audit trail, PDF (jsPDF) and CSV reports, local rule evaluation, pre-generated AI demonstrations |
| Rule engine | TypeScript in `shared/engine`, imported by the app and the API | Scope, Article 5, Annex I/III and Article 6(3), Article 50, Chapter V, obligations, Article 113 deadlines, readiness score, missing-information questions |
| Primary API | Cloudflare Worker `proviso-api` (`worker/`, Workers Free plan) | Orchestration, guardrails, retrieval, Copilot, what-if explanations, allowances, admin, passkey accounts, sync, cron |
| Fallback API | Vercel Function `api/router.js`, bundled by esbuild from `server/vercel-api.ts` and the same Worker handlers | Serves regulation search and non-AI routes if the Worker is unhealthy; paid AI fails closed here |
| Models | Anthropic Claude: Haiku 5.5 (extraction, question wording), Sonnet 5.5 (analysis, Copilot, what-if) with 4.x fallbacks | JSON-schema structured outputs (`output_config.format`) |
| Storage | D1 database `proviso` (SQLite) | Provisions + FTS5 index, KB metadata, users, passkeys, sessions, systems, audit events, rate limits, visitor usage, app settings, monitor log |
| Vectors | Vectorize index `proviso-ai-act` (384-dim cosine), Workers AI `@cf/baai/bge-small-en-v1.5` | Semantic backfill for retrieval |
| Cache | KV namespace bound as `CACHE` | Extractions (30 days, keyed by SHA-256 of the text), Copilot and what-if answers (7 days) |
| CI/CD | GitHub Actions | `ci.yml` (typecheck, tests, build, bundle checks), `deploy-api.yml` (Worker, migrations, secrets, KB load, retrieval comparison), `build-kb.yml` (EUR-Lex ingestion), `live-eval.yml` (owner-triggered live evaluation and demo recording) |

The browser only talks to `eu-ai-checker.vercel.app`. The Vercel function proxies `/api/*` to the Worker when `deploy/status.json` (written by the deploy workflow) reports it healthy, so cookies stay first-party and the public URL never changes.

## Assessment workflow (agentic, bounded)

```
POST /api/assess/extract                        (owner, or visitors while public AI is on; 1 per 24 h)
  1 guard       bound length, strip control chars and delimiter tags, flag instruction-like text
  2 extract     Haiku, schema-constrained JSON (cached by content hash)
  3 validate    enum coercion; drop evidence quotes not found verbatim; drop mismatched use cases
  4 classify    rule engine (human answers and edits always win over re-extraction)
  5 questions   rank missing facts by impact; Haiku rewrites wording only, paths are fixed
  -> facts, provenance, result, questions, trace, signed ticket for one analysis

(the user answers questions or edits facts in the browser; the rules re-run locally)

POST /api/assess/analyze
  1 classify    re-run on the server (the client result is never trusted)
  2 retrieve    direct lookup of decisive provisions + keyword-led search
  3 draft       Sonnet, structured: summary, explanation, key points, gaps, plan, risks, limitations
  4 validate    obligation IDs within the applicable set; chunk IDs within the retrieved set;
                no contradiction of the rule category
  5 retry       once, with the concrete validation errors; then remove anything still invalid
  -> analysis, sources, validation report, trace
```

Other model-backed routes:

- **Copilot** (`/api/copilot`): keyword-led retrieval with semantic backfill, plus anchored provisions (articles the question names; Articles 113/111 for timing questions) → Sonnet answer with quotations → every quotation verified word for word, unverifiable ones removed; unanswerable questions are declined.
- **What-if explanation** (`/api/simulate`): the rule engine computes the before/after delta; Sonnet explains it from retrieved provisions; quotations verified; a summary naming a category the engine did not produce is withheld. No model call if there is nothing to explain or no text to ground it.

Every step returns a trace entry (kind, status, detail, sources). Administrators also see model, tokens, latency and cost; visitors do not. The model's private reasoning is never exposed.

## Retrieval

- **Ingestion** (`scripts/ingest-eurlex.mjs`, `build-kb.yml`): fetches the consolidated HTML (`CELEX:02024R1689-20260727`) and the OJ text, verifies the response is the document (EUR-Lex can return a challenge page), retries, falls back to the Publications Office endpoint, parses articles, annexes (Annex VIII points labelled by section) and recitals, flags amended text, and fails on implausible counts. Writes `kb/corpus.json` (961 chunks) and `kb/ingest-status.json`.
- **Indexing:** D1 `provisions` + FTS5 (porter); embeddings into Vectorize. The deploy reloads D1 when the committed corpus changes.
- **Query:** keyword (FTS5 BM25 with legal-synonym expansion) keeps its order; semantic search adds at most two passages keyword missed; at most two passages per provision. Chosen on measured results: equal-weight fusion and semantic-only retrieval were worse on the held-out set (see EVALUATION.md).
- **Monitoring:** the Worker's daily cron reads the EUR-Lex ELI page for newer consolidated versions and records the result (no model calls).

## Cost and access controls

| Control | Where enforced |
|---|---|
| Public live AI off by default; owner opens it for 1 h to 7 days | Worker, D1 `app_settings` (`/api/admin/settings`) |
| Visitor allowances while open: 1 assessment (extraction + one ticketed analysis), 3 Copilot questions, 1 what-if explanation per 24 h | Worker, D1 `usage_events`, keyed by salted IP hash and signed cookie |
| Global daily caps: 300 public model calls per UTC day, separate 250-call administrator pool | Worker, D1 `rate_limits` (`DAILY_LLM_CAP`, `ADMIN_DAILY_LLM_CAP`) |
| Administrator: passphrase → 30-day signed cookie; 5 attempts per IP per day; constant-time comparison | Worker secret `ADMIN_PASSPHRASE` |
| Vercel fallback refuses all paid AI routes (503) unless `FALLBACK_AI=on` | `server/vercel-api.ts`, tested by `tests/fallback-closed.test.mjs` |
| Retired v1 endpoint `/api/assess` returns 410 and never calls a model | `api/assess.js`, tested by `tests/assess-handler.test.mjs` |
| No scheduled paid usage: Worker cron = EUR-Lex check + purge; no workflow schedules; live evaluation only on owner trigger | Configuration |

Visitors see real AI responses recorded once (`src/data/demo-ai.json`, generated by `scripts/generate-demos.ts`) and labelled as demonstrations.

## Security and privacy

- Secrets only in Worker secrets, GitHub Actions secrets and Vercel server env; never in the bundle or the repository.
- Origin allow-list on state-changing requests; JSON size limits; strict CSP and security headers from Vercel.
- Internal content ("Behind the product": architecture, metrics) is rendered at build time into a Worker module and served only to the administrator by `/api/admin/about`; it is not in the public JavaScript.
- Public `/api/health` exposes only ok/ai/turnstile/accounts.
- Passkeys (WebAuthn); sessions are random tokens stored as SHA-256; workspace queries are scoped to the session's user; export and delete endpoints; purge of inactive accounts after 365 days and of usage rows after 2 days.
- User descriptions are not stored server-side except as cache entries keyed by hash; no analytics or tracking cookies.

## Data model (D1)

`users`, `credentials`, `challenges`, `sessions`, `systems (user_id, id, data JSON)`, `audit_events (hash, prev_hash)`, `rate_limits`, `usage_events`, `app_settings`, `provisions`, `provisions_fts`, `kb_meta`, `reg_monitor`. Migrations: `worker/migrations/0001_init.sql`, `0002_usage.sql`, `0003_settings.sql`.

## Key product decisions

| Decision | Why |
|---|---|
| Deterministic rules decide the category; models only extract and explain | A confident wrong answer is worse than none in a regulatory product; rules are testable and auditable |
| Show provisional results and ask follow-up questions | First-pass extraction is right about 82% of the time; the remaining cases are surfaced, not hidden |
| Verify every quotation and remove failures | 8% of model evidence quotes were invented in the live evaluation; none reached users |
| Keyword-led retrieval | Measured: beat semantic and equal-weight hybrid on a held-out set |
| Owner-only live AI with recorded demonstrations | Public portfolio product with zero idle cost and no abuse exposure |
| Browser-first workspace, optional passkey accounts | Value in seconds without sign-up; no passwords to store |
| Two runtimes, one codebase | The public URL keeps working if Cloudflare is unavailable; paid AI fails closed on the fallback |
