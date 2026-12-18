// The Vercel fallback must refuse every paid AI route by default (no FALLBACK_AI), for visitors and
// with any cookie, and must never reach the model. Run after building api/router.js:
//   node tests/fallback-closed.test.mjs
import http from 'node:http';
import assert from 'node:assert/strict';

let modelHits = 0;
const model = http.createServer((_q, r) => { modelHits++; r.end('{}'); });
await new Promise((r) => model.listen(8797, r));
delete process.env.FALLBACK_AI;
process.env.DISABLE_UPSTREAM = '1';
process.env.ANTHROPIC_API_KEY = 'test';
process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:8797';
process.env.ADMIN_PASSPHRASE = 'a long test passphrase';
const { default: handler } = await import('../api/router.js');

async function call(route, body, cookie = '') {
  return new Promise((resolve) => {
    const req = new http.IncomingMessage(null);
    req.method = 'POST';
    req.url = `/api/router?__p=${route}`;
    req.headers = { origin: 'https://eu-ai-checker.vercel.app', 'content-type': 'application/json', cookie, 'x-forwarded-for': '198.51.100.9' };
    let status = 0, out = '';
    const res = { headersSent: false, setHeader() {}, getHeader() {}, set statusCode(v) { status = v; }, get statusCode() { return status; }, end(s) { out += s ?? ''; resolve({ status, json: JSON.parse(out || '{}') }); }, write(s) { out += s; } };
    handler(req, res);
    process.nextTick(() => { req.push(JSON.stringify(body)); req.push(null); });
  });
}

for (const [route, body] of [['assess/extract', { description: 'We built a CV ranking tool for EU employers that scores and ranks applicants.' }], ['assess/analyze', { description: 'x', facts: {}, meta: {} }], ['copilot', { question: 'What is a deployer?' }], ['simulate', { before: {}, after: {} }]]) {
  for (const cookie of ['', 'pv_admin=9999999999.forged']) {
    const r = await call(route, body, cookie);
    assert.equal(r.status, 503, `${route} should fail closed (${r.status} ${JSON.stringify(r.json)})`);
    assert.equal(r.json.error.code, 'ai_unavailable');
  }
}
assert.equal(modelHits, 0, 'the fallback must never reach the model by default');
model.close();
console.log('Vercel fallback fails closed for paid AI: 8/8');
