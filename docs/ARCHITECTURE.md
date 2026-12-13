# Architecture

## Principles

1. **Rules decide, models explain.** The regulatory category is computed by deterministic code over confirmed facts. Language models extract facts and write prose; they never set the category.
2. **Every claim is checkable.** Rule steps cite provisions; model citations must match retrieved text verbatim; obligations and actions reference IDs from a fixed library.
3. **Degrade, don't fail.** The rule engine runs in the browser, so the questionnaire, classification, simulator, readiness and reports work without the API.
4. **Bounded cost and blast radius.** Per-IP and global daily caps, caching, the cheap model for high-volume steps, and no unbounded agent loops.

## Components

| Component | Technology | Responsibility |
|---|---|---|
| Web app | React 19, TypeScript, Tailwind 4, Vite; hosted on Vercel | UI, local workspace (localStorage), audit hash chain, PDF/CSV reports, local rule evaluation |
| Rule engine | TypeScript in `shared/engine`, imported by app and Worker | Classification, obligations, deadlines, missing-information questions, readiness |
| API | Cloudflare Worker (`worker/`) | Orchestration, guardrails, retrieval, copilot, auth, sync, cron |
| Models | Claude Haiku 5.5 (extraction, question wording), Claude Sonnet 5.5 (analysis, copilot) | JSON-schema structured outputs (`output_config.format`) |
| Storage | D1 (SQLite) | Provisions with FTS5 index, KB metadata, users, passkeys, sessions, systems, audit events, rate limits, monitor log |
| Vectors | Vectorize (384-dim cosine), Workers AI `@cf/baai/bge-small-en-v1.5` | Semantic retrieval |
| Cache | KV | Extraction results (30 days, keyed by SHA-256 of text) and copilot answers (7 days) |
| Abuse protection | Turnstile → signed 1-hour HttpOnly cookie | Gate for model-backed endpoints |
| CI/CD | GitHub Actions | Tests, evaluation, build; Worker deploy; ingestion |

The Vercel project rewrites `/api/*` to the Worker, so the browser talks to one origin and session cookies are first-party.

## Assessment workflow

```
POST /api/assess/extract
  1 guard       bound length, strip control chars and delimiter tags, flag instruction-like text
  2 extract     Haiku, schema-constrained JSON (cache by content hash)
  3 validate    enum coercion; drop evidence quotes not found verbatim; drop mismatched use cases
  4 classify    rule engine (merge: human answers and edits always win over re-extraction)
  5 questions   rank missing facts by impact; Haiku rewrites wording only, paths are fixed
  -> facts, provenance, result, questions, trace

(user answers / edits facts in the browser; the rules re-run locally)

POST /api/assess/analyze
  1 classify    re-run on the server (client result is never trusted)
  2 retrieve    direct lookup of decisive provisions + hybrid search on the purpose
  3 draft       Sonnet, structured: summary, explanation, key points, gaps, plan, risks, limitations
  4 validate    obligation IDs ∈ applicable set; chunk IDs ∈ retrieved set; no contradiction of the rule category
  5 retry       once, with the concrete validation errors; then remove anything still invalid
  -> analysis, sources, validation report, cost, trace
```

Each step is returned as a trace entry (kind, status, detail, latency, model, tokens, cost, sources), which the UI renders as the activity timeline. The model's private reasoning is not exposed.

## Retrieval

- **Ingestion** (`scripts/ingest-eurlex.mjs`): fetches the consolidated HTML (`CELEX:02024R1689-20260727`) and the OJ text, parses `div.eli-subdivision#art_N`, `div#anx_X` and `#rct_N`, chunks by numbered paragraph or annex point (max ~1,500 chars), tracks `▼M1/▼B` markers to flag amended text, and fails if counts are implausible (fewer than 113 articles, 13 annexes or 180 recitals).
- **Indexing:** D1 `provisions` table plus FTS5 (`porter` tokenizer); embeddings into Vectorize via the Workers AI REST API.
- **Query:** semantic top-k and BM25 top-k merged by reciprocal rank fusion (k=60); exact references ("Article 50", "Annex III") resolve directly.
- **Monitoring:** a daily cron reads the EUR-Lex ELI page for consolidated versions newer than the ingested one and records the result; an optional webhook (n8n) can notify.

## Security

- Secrets only in Worker secrets and Vercel server env; never in the bundle.
- Origin allow-list on state-changing requests; JSON size limits; strict CSP from Vercel.
- Passkeys (WebAuthn, `@simplewebauthn/server`); sessions are 32-byte random tokens, stored as SHA-256.
- All workspace queries filter by `user_id` from the session. Export and delete endpoints; nightly purge of accounts inactive for over 365 days.

## Data model (D1)

`users`, `credentials`, `challenges`, `sessions`, `systems (user_id, id, data JSON)`, `audit_events (hash, prev_hash)`, `rate_limits`, `provisions`, `provisions_fts`, `kb_meta`, `reg_monitor`. See `worker/migrations/0001_init.sql`.
