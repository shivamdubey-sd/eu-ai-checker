# Deployment

## Frontend (Vercel)

The existing Vercel project builds from `main` (`npm run build`, output `dist`). `vercel.json` rewrites `/api/*` to the Worker and serves the SPA for all other paths. The production URL stays https://eu-ai-checker.vercel.app.

Vercel environment variables:
- `VITE_TURNSTILE_SITE_KEY`: public Turnstile site key (optional; without it the API runs without a challenge).
- `ANTHROPIC_API_KEY`: only for the v1 compatibility endpoint `api/assess.js`.

## API (Cloudflare Worker)

`.github/workflows/deploy-api.yml` runs on pushes that touch `worker/`, `shared/` or `scripts/`, or manually:
1. Reports which secrets are configured (names only).
2. Creates the Vectorize index if missing.
3. `wrangler deploy` (D1 and KV are auto-provisioned on first deploy).
4. Applies D1 migrations.
5. Copies `ANTHROPIC_API_KEY`, `TURNSTILE_SECRET_KEY` and the optional `N8N_WEBHOOK_URL` into Worker secrets, and generates `SESSION_SECRET` once.
6. Ingests the AI Act if the knowledge base is empty (or when `reingest` is selected).
7. Smoke-tests `/api/health` and `/api/regulation/status`.
8. Commits `deploy/status.json` (no secret values) with the Worker URL and health.

Required GitHub Actions secrets: `CLOUDFLARE_API_TOKEN` (Workers, D1, Vectorize edit; Workers AI read), `CLOUDFLARE_ACCOUNT_ID`, `ANTHROPIC_API_KEY`, `TURNSTILE_SECRET_KEY`.

## Rollback

- Frontend: promote a previous deployment in Vercel, or reset `main` to `backup/v1-original` (original app) or an earlier commit.
- API: `wrangler rollback` in `worker/`.

## Cost controls

| Control | Default |
|---|---|
| Global model calls per day | 600 (`DAILY_LLM_CAP`) |
| Assessment calls per IP per day | 25 |
| Copilot calls per IP per day | 40 |
| Extraction cache | 30 days |
| Copilot cache | 7 days |

Hosting stays within the free tiers of Vercel Hobby and Cloudflare Workers Free (100k requests/day, D1 5 GB, Vectorize 5M stored dimensions, Workers AI 10k neurons/day, Turnstile free).
