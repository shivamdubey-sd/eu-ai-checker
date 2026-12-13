# Proviso – AI Compliance Checker

**AI-Powered Regulatory Intelligence** for the EU AI Act.

**Live:** https://eu-ai-checker.vercel.app

Proviso turns a plain-language description of an AI system into a traceable EU AI Act assessment. It finds the rules that apply, explains each conclusion with its legal basis, maps obligations to the evidence an auditor would expect, and turns gaps into a remediation plan the team can track.

> Preliminary, AI-assisted assessments for information purposes. Not legal advice and not a conformity assessment.

## What it does

| Capability | How it works |
|---|---|
| Conversational assessment | A fast model extracts ~40 regulatory facts from free text as schema-constrained JSON, each backed by a verbatim quote. Missing decisive facts produce targeted follow-up questions instead of a guess. |
| Explainable classification | A deterministic rule engine (`shared/engine`) decides scope, Article 5 prohibitions, Annex I and Annex III high-risk status, the Article 6(3) derogation, Article 50 transparency and Chapter V general-purpose AI duties. Every step shows the facts used and the provisions it relies on. |
| Agentic analysis | Retrieve decisive provisions → draft explanation, gaps, risks and plan → validate obligation IDs, citations and consistency with the rules → one controlled retry with explicit feedback → remove anything still invalid. |
| Copilot with verified citations | Hybrid retrieval (Vectorize + D1 FTS5, reciprocal rank fusion). Quotes are checked word for word against retrieved text; unverifiable citations are removed, and answers with none left are withheld. |
| Evidence-based readiness | Transparent weighted score by obligation criticality. "Verified" counts only when all expected evidence is recorded. |
| What-if simulator | Change purpose, role, profiling, oversight or deployment and compare categories, obligations and deadlines. Deterministic and instant. |
| Governance workspace | Inventory, action centre, risk register, regulatory updates with impact analysis, PDF and CSV reports, and a SHA-256 hash-chained audit trail. |
| Human oversight | Editable facts, reviewer overrides with written justification, sign-off. |

Knowledge base: the AI Act from EUR-Lex. Articles and annexes come from the consolidated text of 27 July 2026, which includes the Digital Omnibus (Regulation (EU) 2026/1744); recitals come from the Official Journal text. Application dates follow Article 113 as amended: Annex III high-risk duties from 2 Dec 2027, Annex I from 2 Aug 2028.

## Architecture

```
Browser (React, Vercel) ──/api──▶ Cloudflare Worker ──▶ Claude (Haiku: extraction, Sonnet: analysis/copilot)
   │ shared rule engine              │ guardrails, validators, orchestration
   │ local workspace + audit chain   ├──▶ D1 (provisions + FTS5, accounts, systems, audit, rate limits)
   │ PDF reports                     ├──▶ Vectorize + Workers AI (bge-small embeddings)
                                     ├──▶ KV (response cache)
                                     └──▶ Turnstile (human verification)
GitHub Actions: CI (tests, eval, build) · Worker deploy · EUR-Lex ingestion
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The product case study is in [docs/CASE_STUDY.md](docs/CASE_STUDY.md), and evaluation is in [docs/EVALUATION.md](docs/EVALUATION.md).

## Repository layout

```
shared/engine        Rule engine, obligation library, readiness score, validators, evaluation scenarios
shared/regulatory    Source registry, versioning, curated change log
worker/              Cloudflare Worker API (TypeScript), D1 migrations
src/                 React app (pages, components, store, reports)
api/assess.js        v1 endpoint kept for compatibility (Vercel Function)
scripts/             EUR-Lex parser, ingestion and embedding
eval/                Evaluation runner -> src/data/eval-results.json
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

Tests: `npx vitest run` (unit and rule scenarios) and `bash tests/integration/run-all.sh` (API checks against a mock model, normal and adversarial; regenerates `src/data/eval-results.json`).

## Deployment and configuration

The app deploys from `main` through the existing Vercel project. The API deploys through `.github/workflows/deploy-api.yml`. Full steps are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

| Where | Name | Purpose |
|---|---|---|
| GitHub Actions secret | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | Deploy Worker, D1, Vectorize, Workers AI |
| GitHub Actions secret | `ANTHROPIC_API_KEY` | Copied into the Worker as a secret |
| GitHub Actions secret | `TURNSTILE_SECRET_KEY` | Human verification (server side) |
| GitHub Actions secret (optional) | `N8N_WEBHOOK_URL` | Notification when EUR-Lex publishes a newer consolidated text |
| Vercel env | `VITE_TURNSTILE_SITE_KEY` | Public Turnstile site key |
| Vercel env | `ANTHROPIC_API_KEY` | Used only by the v1 compatibility endpoint |

No secret is committed; the browser never receives a model API key.

## Built by

Shivam Dubey, AI Product Manager. [LinkedIn](https://www.linkedin.com/in/shivamdubey-productmanager/)
