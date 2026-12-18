// Simulates Vercel routing for the committed API bundle: applies the rewrites from vercel.json
// (/api/<route> -> /api/router?__p=<route>) and serves api/router.js on port 8787.
import http from 'node:http';
import fs from 'node:fs';
process.env.ANTHROPIC_API_KEY = 'test-key';
process.env.FALLBACK_AI ??= 'on'; // exercise the handlers; tests/fallback-closed.test.mjs covers the default
process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:8788';
process.env.APP_ORIGIN ??= 'http://localhost:5173';
const { default: handler } = await import('./router.mjs');
const cfg = JSON.parse(fs.readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'));
const rules = cfg.rewrites.filter((r) => r.destination.startsWith('/api/router')).map((r) => {
  const re = new RegExp('^' + r.source.replace(':rest*', '(.*)') + '$');
  return { re, dest: r.destination };
});
http
  .createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    for (const { re, dest } of rules) {
      const m = u.pathname.match(re);
      if (m) {
        const d = dest.replace(':rest*', m[1] ?? '');
        const q = u.searchParams.toString();
        req.url = d + (q ? '&' + q : '');
        return handler(req, res);
      }
    }
    res.statusCode = 404;
    res.end('NOT_FOUND');
  })
  .listen(8787, '127.0.0.1');
