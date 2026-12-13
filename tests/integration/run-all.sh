#!/usr/bin/env bash
# Starts the Worker locally (wrangler dev, local D1/KV) with an Anthropic mock and runs the API checks
# twice: once with a well-behaved model and once with an adversarial one.
set -euo pipefail
export WRANGLER_SEND_METRICS=false
cd "$(dirname "$0")/../.."
mkdir -p build
node -e "import('./scripts/eurlex-parser.mjs').then(m=>{const fs=require('fs');const c=m.parseConsolidated(fs.readFileSync('tests/fixtures/eurlex-sample.html','utf8'),{sourceUrl:'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:02024R1689-20260727',version:'test'});fs.writeFileSync('build/test-corpus.sql',m.toSql(c,{consolidated_version:'20260727'}))})"
cd worker
printf 'ANTHROPIC_API_KEY=test-key\nANTHROPIC_BASE_URL=http://127.0.0.1:8788\nSESSION_SECRET=ci\n' > .dev.vars
npx wrangler d1 migrations apply DB --local -c wrangler.local.jsonc >/dev/null
npx wrangler d1 execute DB --local -c wrangler.local.jsonc --file=../build/test-corpus.sql >/dev/null
cd ..
status=0
for mode in good bad; do
  MOCK_MODE=$mode node tests/integration/mock-anthropic.mjs > /tmp/mock-$mode.log 2>&1 & MOCK=$!
  (cd worker && npx wrangler dev -c wrangler.local.jsonc --port 8787 --ip 127.0.0.1 --persist-to ../build/wrangler-$mode > /tmp/wrangler-$mode.log 2>&1) & WR=$!
  for i in $(seq 1 60); do curl -sf http://127.0.0.1:8787/api/health >/dev/null && break; sleep 1; done
  if [ "$mode" = bad ]; then
    (cd worker && npx wrangler d1 migrations apply DB --local -c wrangler.local.jsonc --persist-to ../build/wrangler-bad >/dev/null && npx wrangler d1 execute DB --local -c wrangler.local.jsonc --persist-to ../build/wrangler-bad --file=../build/test-corpus.sql >/dev/null)
  else
    (cd worker && npx wrangler d1 migrations apply DB --local -c wrangler.local.jsonc --persist-to ../build/wrangler-good >/dev/null && npx wrangler d1 execute DB --local -c wrangler.local.jsonc --persist-to ../build/wrangler-good --file=../build/test-corpus.sql >/dev/null)
  fi
  MOCK_MODE=$mode node tests/integration/api.check.mjs || status=1
  kill $MOCK $WR 2>/dev/null || true
  pkill -f "wrangler dev" 2>/dev/null || true
  sleep 1
done
# Same checks against the Vercel Functions build of the API (in-memory platform)
rm -rf build/vercel-sim && mkdir -p build/vercel-sim/kb
npx esbuild "api/[...path].ts" --bundle --platform=node --format=esm --outfile=build/vercel-sim/api.mjs --log-level=warning
node -e "import('./scripts/eurlex-parser.mjs').then(m=>{const fs=require('fs');const c=m.parseConsolidated(fs.readFileSync('tests/fixtures/eurlex-sample.html','utf8'),{sourceUrl:'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:02024R1689-20260727',version:'test'});fs.writeFileSync('build/vercel-sim/kb/corpus.json',JSON.stringify({meta:{consolidated_version:'20260727'},chunks:c}))})"
cat > build/vercel-sim/serve.mjs <<'JS'
import http from 'node:http';
process.env.ANTHROPIC_API_KEY = 'test-key'; process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:8788'; process.env.APP_ORIGIN = 'http://localhost:5173';
const { default: handler } = await import('./api.mjs');
http.createServer((req, res) => handler(req, res)).listen(8787, '127.0.0.1');
JS
for mode in good bad; do
  MOCK_MODE=$mode node tests/integration/mock-anthropic.mjs > /tmp/mock-v-$mode.log 2>&1 & MOCK=$!
  (cd build/vercel-sim && node serve.mjs) & SRV=$!
  for i in $(seq 1 30); do curl -sf http://127.0.0.1:8787/api/health >/dev/null && break; sleep 1; done
  MOCK_MODE=$mode node tests/integration/api.check.mjs || status=1
  kill $MOCK $SRV 2>/dev/null || true
  sleep 1
done
node eval/run-eval.mjs
exit $status
