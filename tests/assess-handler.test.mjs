// The retired v1 endpoint must fail closed: no model call, HTTP 410, whatever the input.
// Run: node tests/assess-handler.test.mjs
import http from 'node:http';
import assert from 'node:assert/strict';

let modelHits = 0;
const srv = http.createServer((_req, res) => { modelHits++; res.end('{}'); });
await new Promise((r) => srv.listen(8799, r));
process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:8799';
process.env.ANTHROPIC_API_KEY = 'test';
const { default: handler } = await import('../api/assess.js');

for (const body of ['{"description":"We built a CV ranking tool for EU employers that scores applicants."}', '{}', 'not json']) {
  let status = 0, payload = '';
  await handler({ method: 'POST', headers: {}, body }, { setHeader() {}, set statusCode(v) { status = v; }, end(s) { payload = s; } });
  assert.equal(status, 410);
  assert.equal(JSON.parse(payload).error.code, 'gone');
}
assert.equal(modelHits, 0, 'the retired endpoint must never reach the model');
srv.close();
console.log('retired v1 endpoint fails closed: 3/3');
