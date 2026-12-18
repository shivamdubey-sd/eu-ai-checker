# Maintenance runbook

Proviso is feature-complete and in maintenance mode (since 18 Dec 2026). Nothing runs that costs money unless the owner starts it.

## What runs on its own (all free)

| Process | Schedule | Paid AI? |
|---|---|---|
| Worker cron (`worker/wrangler.jsonc`) | Daily 04:17 UTC | No. Checks the EUR-Lex page for a newer consolidated text and purges expired rows |
| `ci.yml` | On push and pull request | No. Uses a local mock of the model API |
| `deploy-api.yml` | On push to `main` touching the API, KB or workflow; manual | No. Workers AI embeddings only when the KB changes (free allowance) |
| `build-kb.yml` | On push to `v2-platform` touching the ingest scripts; manual | No |
| `live-eval.yml` | Only when `eval/live-trigger.txt` changes on `main`, or run manually | **Yes**, about $0.80, guarded at $0.45 + $0.55 |

There are no scheduled workflows. Hosting is on Vercel Hobby and Cloudflare Workers Free, whose limits stop requests rather than bill overage (check the Cloudflare account is on the Free plan; a Paid plan bills usage).

Recommended backstop: a monthly spend limit on the Anthropic API key (Anthropic Console > Settings > Limits).

## Administrator access

1. The passphrase is the GitHub Actions secret `ADMIN_PASSPHRASE`; the deploy copies it into the Worker.
2. Sign in at https://eu-ai-checker.vercel.app/admin (not linked from the app). The browser keeps a signed cookie for 30 days. Five attempts per IP per day.
3. As administrator: visitor limits do not apply, AI calls use a separate 250-call daily pool, activity timelines show model, latency and cost, and the internal page `/about` ("Behind the product") is available.
4. **Rotate the passphrase:** update the GitHub secret, then redeploy (step 1 under "Redeploy"). Existing admin cookies stop working because they are signed with the passphrase.

## Public live AI (off by default)

- At `/admin` → **Public live AI** → choose 1 hour, 24 hours, 3 days or 7 days → **Turn on**. It switches itself off at the end of the period, or use **Turn off now**.
- While on: each visitor gets 1 live assessment (extraction plus one analysis), 3 Copilot questions and 1 what-if explanation per 24 hours, under a global cap of 300 model calls per day. Worst case at the cap is about $10 per day (300 calls at the measured cost of the most expensive call, an analysis draft); typical use is far lower.
- While off (the default): every paid route returns 403 for visitors; the app shows labelled, pre-recorded AI demonstrations.
- The setting lives in D1 (`app_settings`). The Vercel fallback never serves paid AI, whatever the setting.

## Redeploy, rollback, refresh

- **Redeploy the API:** change `deploy/trigger.txt` on `main` (via `v2-platform` and CI), or run "Deploy API" from the Actions tab. Writes `deploy/status.json`.
- **Rollback the app:** promote an earlier deployment in Vercel, or reset `main` to an earlier commit; `backup/v1-original` holds the original v1 app.
- **Rollback the API:** `npx wrangler rollback` in `worker/` with Cloudflare credentials.
- **Refresh the regulation text:** run "Build knowledge base" from the Actions tab (input: consolidated version, e.g. `20260727`) on `v2-platform`. Check `kb/ingest-status.json`; merge through CI to `main`; the deploy reloads D1 automatically when the corpus changes. When EUR-Lex publishes a new consolidated version, also review `shared/engine` dates and rules against it (`shared/regulatory/changes.ts`).
- **Re-record demonstrations or re-run the live evaluation (paid):** change `eval/live-trigger.txt` on `main`. Results: `src/data/demo-ai.json`, `eval/live-results.json`, `eval/live-status.txt`.

## Restarting development

1. Branch from `main` (work has been done on `v2-platform`; CI runs on both).
2. `npm install && (cd worker && npm install)`; `cp worker/.dev.vars.example worker/.dev.vars` and add your own key for real calls, or use the mock.
3. Local checks before any push (CI runs the same):
   - `npm run typecheck`
   - `npx vitest run` (rule scenarios, unit, retrieval on the real corpus)
   - `bash tests/integration/run-all.sh` (Worker and Vercel runtimes, normal and adversarial mock model; regenerates `src/data/eval-results.json`)
   - `node tests/assess-handler.test.mjs && node tests/fallback-closed.test.mjs`
4. Generated files must be rebuilt in this order when their inputs change: `npm run build:internal` (internal page from `internal/` and `src/data/eval-results.json`), then `node scripts/build-api.mjs` (Vercel bundle `api/router.js`). CI fails if either is stale.
5. Merge to `main` only after CI passes. Pushing to `main` deploys the app (Vercel) and, if API files changed, the Worker. The deploy bot then commits `deploy/status.json` to `main`; merge `main` back into your branch before the next promotion.

## Secrets and configuration

| Where | Name | Purpose |
|---|---|---|
| GitHub Actions | `CLOUDFLARE_API_TOKEN` | Deploy (token "Proviso-GitHub-Deployment", including D1, Vectorize and Workers AI permissions) |
| GitHub Actions | `ANTHROPIC_API_KEY` | Copied into the Worker |
| GitHub Actions | `ADMIN_PASSPHRASE` | Copied into the Worker; also used by `live-eval.yml` |
| GitHub Actions (optional) | `TURNSTILE_SECRET_KEY`, `N8N_WEBHOOK_URL` | Bot check; EUR-Lex change notification |
| Worker | `SESSION_SECRET` | Generated once by the deploy |
| Vercel (optional) | `ANTHROPIC_API_KEY` | No longer used by any route: the v1 endpoint is retired and the fallback has paid AI disabled. Can be removed |
| Vercel (never set in production) | `FALLBACK_AI` | `on` re-enables paid AI on the fallback; for local tests only |

All Proviso Cloudflare resources are named `proviso*` (Worker `proviso-api`, D1 `proviso`, Vectorize `proviso-ai-act`, KV `CACHE` binding). Other projects in the account (Impleo) are not referenced by any Proviso configuration.
