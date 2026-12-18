# Deployment

## Frontend (Vercel)

The existing Vercel project builds from `main` (`npm run build`, output `dist`). `vercel.json` rewrites `/api/*` to the Worker and serves the SPA for all other paths. The production URL stays https://eu-ai-checker.vercel.app.

Vercel environment variables:
- `VITE_TURNSTILE_SITE_KEY`: public Turnstile site key (optional; without it the API runs without a challenge).
- `ANTHROPIC_API_KEY`: no longer used. The v1 endpoint `api/assess.js` is retired (returns 410) and the Vercel fallback has paid AI disabled unless `FALLBACK_AI=on`; the variable can be removed.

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

Required GitHub Actions secrets: `CLOUDFLARE_API_TOKEN` (Workers Scripts, D1, Vectorize edit; Workers AI read) and `ANTHROPIC_API_KEY`. `CLOUDFLARE_ACCOUNT_ID` is optional when the token can access exactly one account. `TURNSTILE_SECRET_KEY` is optional.

## Switchover

The Vercel API function reads `deploy/status.json`. When it reports a healthy Worker with AI configured and the knowledge base loaded, `/api/*` is proxied to the Worker (accounts, sync, semantic search). Until then the same handlers run on Vercel. Set `API_UPSTREAM` in Vercel to force a target, or `DISABLE_UPSTREAM=1` to stay on Vercel.

## Rollback

- Frontend: promote a previous deployment in Vercel, or reset `main` to `backup/v1-original` (original app) or an earlier commit.
- API: `wrangler rollback` in `worker/`.

## Cost controls

| Control | Default |
|---|---|
| Public live AI | Off by default; the owner turns it on for 1 hour to 7 days at `/admin` (D1 `app_settings`) |
| Live AI assessments per visitor per 24 hours (when on) | 1 (one extraction plus one analysis of that draft, via a signed ticket) |
| Copilot questions per visitor per 24 hours | 3 |
| AI what-if explanations per visitor per 24 hours | 1 |
| Global public model calls per UTC day | 300 (`DAILY_LLM_CAP`) |
| Administrator model calls per UTC day | 150 (`ADMIN_DAILY_LLM_CAP`), separate pool |
| Extraction cache | 30 days |
| Copilot and what-if cache | 7 days |

**Zero cost when idle.** No scheduled job calls a paid API: the Worker's daily cron only checks EUR-Lex for changes and purges expired rows; there are no scheduled workflows, and deploys use Workers AI embeddings only within its free allowance; the live evaluation and demo generation (`live-eval.yml`) run only when the owner triggers them. Hosting is on the Vercel Hobby and Cloudflare Workers Free plans, whose limits stop requests rather than bill for overage.

A visitor is identified by a salted hash of the IP address and a signed first-party cookie; an allowance is refused if either has used it, and failed AI calls do not use it. Samples, the deterministic simulator, the regulation explorer and PDF/CSV reports make no AI calls and are unlimited.

**How enforceable each limit is.** On Cloudflare (D1) the visitor and global limits are shared by every request. On the Vercel fallback they are kept in memory per function instance, backed by a signed cookie ledger, so a determined user who clears cookies and lands on a fresh instance could get more; the global cap is likewise per instance there. Since maintenance mode, the Vercel fallback refuses all paid AI routes, so it cannot bypass these limits. The hard backstop on spend is a monthly limit on the Anthropic API key, set in the Anthropic Console (Settings > Limits).

**Administrator access.** Set the `ADMIN_PASSPHRASE` GitHub secret (copied to the Worker on deploy; add the same value as a Vercel environment variable if you need it on the fallback). Unlock on the Settings page; it lasts 30 days in that browser, allows 5 attempts per IP per day, and uses the separate administrator pool.

Hosting stays within the free tiers of Vercel Hobby and Cloudflare Workers Free (100k requests/day, D1 5 GB, Vectorize 5M stored dimensions, Workers AI 10k neurons/day, Turnstile free).
