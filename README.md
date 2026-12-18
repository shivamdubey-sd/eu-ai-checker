# Proviso – AI Compliance Checker

**AI-Powered Regulatory Intelligence** for the EU AI Act.

**Live:** https://eu-ai-checker.vercel.app · **Status:** feature-complete, maintenance mode (Dec 2026). Live AI is owner-only by default; visitors see recorded, labelled AI demonstrations, so the public demo costs nothing when idle.

Proviso turns a plain-language description of an AI system into a traceable EU AI Act assessment. It finds the rules that apply, explains each conclusion with its legal basis, maps obligations to the evidence an auditor would expect, and turns gaps into a remediation plan the team can track.

> Preliminary, AI-assisted assessments for information purposes. Not legal advice and not a conformity assessment.

## What it does

| Capability | How it works |
|---|---|
| Conversational assessment | A fast model extracts ~40 regulatory facts from free text as schema-constrained JSON, each backed by a verbatim quote. Missing decisive facts produce targeted follow-up questions instead of a guess. |
| Explainable classification | A deterministic rule engine (`shared/engine`) decides scope, Article 5 prohibitions, Annex I and Annex III high-risk status, the Article 6(3) derogation, Article 50 transparency and Chapter V general-purpose AI duties. Every step shows the facts used and the provisions it relies on. |
| Agentic analysis | Retrieve decisive provisions → draft explanation, gaps, risks and plan → validate obligation IDs, citations and consistency with the rules → one controlled retry with explicit feedback → remove anything still invalid. |
| Copilot with verified citations | Keyword-led retrieval (D1 FTS5) with semantic backfill (Vectorize), chosen on measured results. Quotes are checked word for word against retrieved text; unverifiable citations are removed, and unanswerable questions are declined. |
| Evidence-based readiness | Transparent weighted score by obligation criticality. "Verified" counts only when all expected evidence is recorded. |
| What-if simulator | Change purpose, role, profiling, oversight or deployment and compare categories, obligations and deadlines. Deterministic and instant, with an optional grounded AI explanation of the change. |
| Governance workspace | Inventory, action centre, risk register, regulatory updates with impact analysis, PDF and CSV reports, and a SHA-256 hash-chained audit trail. |
| Human oversight | Editable facts, reviewer overrides with written justification, sign-off. |

Knowledge base: the AI Act from EUR-Lex. Articles and annexes come from the consolidated text of 27 July 2026, which includes the Digital Omnibus (Regulation (EU) 2026/1744); recitals come from the Official Journal text. Application dates follow Article 113 as amended: Annex III high-risk duties from 2 Dec 2027, Annex I from 2 Aug 2028.

## Architecture

```
Browser (React, Vercel) ──/api──▶ Vercel function ──proxy──▶ Cloudflare Worker ──▶ Claude (Haiku: extraction; Sonnet: analysis, Copilot, what-if)
   │ shared rule engine            (fallback: no paid AI)      │ guardrails, validators, allowances, owner switch
   │ local workspace + audit chain                              ├──▶ D1 (provisions + FTS5, accounts, systems, audit, usage, settings)
   │ PDF/CSV reports, demo data                                 ├──▶ Vectorize + Workers AI (bge-small embeddings)
                                                                └──▶ KV (response cache)
GitHub Actions: CI · Worker deploy · EUR-Lex ingestion · owner-triggered live evaluation
```

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): components, AI workflows, retrieval, cost and access controls, security, product decisions
- [docs/EVALUATION.md](docs/EVALUATION.md): datasets, methodology, retrieval and live AI results, limitations
- [docs/MAINTENANCE.md](docs/MAINTENANCE.md): admin access, enabling public live AI, redeploy, rollback, KB refresh, restarting development
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): infrastructure setup and cost controls
- [docs/CASE_STUDY.md](docs/CASE_STUDY.md): product case study

## Repository layout

```
shared/engine        Rule engine, obligation library, readiness score, validators, evaluation scenarios
shared/regulatory    Source registry, versioning, curated change log
worker/              Cloudflare Worker API (TypeScript), D1 migrations
src/                 React app (pages, components, store, reports)
server/              Vercel fallback API source (bundled to api/router.js)
api/                 Vercel functions: router.js (generated), assess.js (retired v1, returns 410)
internal/            Admin-only "Behind the product" content (rendered into the Worker at build time)
shared/demo          Inputs for the recorded AI demonstrations
scripts/             EUR-Lex parser and ingestion, embedding, API bundle, demo recording
eval/                Retrieval datasets (dev, held-out), retrieval comparison, live evaluation harness and results
tests/               Unit tests (vitest), integration checks, fixtures
```

## Running locally

```bash
npm install && (cd worker && npm install)
cp worker/.dev.vars.example worker/.dev.vars        # add your own ANTHROPIC_API_KEY
(cd worker && npx wrangler d1 migrations apply DB --local -c wrangler.local.jsonc)
(cd worker && npx wrangler dev -c wrangler.local.jsonc --port 8787)   # API
npm run dev                                          # app on http://localhost:5173 (proxies /api)
```

Tests: `npx vitest run` (unit, rule scenarios, retrieval), `bash tests/integration/run-all.sh` (API checks on both runtimes against a mock model, normal and adversarial; regenerates `src/data/eval-results.json`), and `node tests/assess-handler.test.mjs && node tests/fallback-closed.test.mjs` (paid AI fails closed outside the Worker). See [docs/MAINTENANCE.md](docs/MAINTENANCE.md).

## Deployment and configuration

The app deploys from `main` through the existing Vercel project. The API deploys through `.github/workflows/deploy-api.yml`. Full steps are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

| Where | Name | Purpose |
|---|---|---|
| GitHub Actions secret | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | Deploy Worker, D1, Vectorize, Workers AI |
| GitHub Actions secret | `ANTHROPIC_API_KEY` | Copied into the Worker as a secret |
| GitHub Actions secret | `ADMIN_PASSPHRASE` | Owner access at `/admin`; copied into the Worker |
| GitHub Actions secret (optional) | `TURNSTILE_SECRET_KEY` | Human verification (server side) |
| GitHub Actions secret (optional) | `N8N_WEBHOOK_URL` | Notification when EUR-Lex publishes a newer consolidated text |
| Vercel env (optional) | `VITE_TURNSTILE_SITE_KEY` | Public Turnstile site key |
| Vercel env | `ANTHROPIC_API_KEY` | No longer used (v1 endpoint retired; fallback has paid AI off); can be removed |

No secret is committed; the browser never receives a model API key.

## Built by

Shivam Dubey, AI Product Manager. [LinkedIn](https://www.linkedin.com/in/shivamdubey-productmanager/)
