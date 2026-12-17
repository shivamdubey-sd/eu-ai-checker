// Minimal Anthropic Messages API mock for offline integration tests.
// Behaves adversarially on purpose in some cases to exercise guardrails.
import http from 'node:http';

const MODE = process.env.MOCK_MODE ?? 'good';
let calls = 0;

function extract(user) {
  const d = user.toLowerCase();
  const hr = /cv|candidate|applicant|recruit/.test(d);
  const chat = /chatbot|customer question/.test(d);
  return {
    system_name: hr ? 'TalentRank' : chat ? 'ShopAssist' : 'System',
    summary: 'Test summary',
    intended_purpose: hr ? 'Rank job applicants' : 'Answer customer questions',
    sector: hr ? 'recruitment_hr' : chat ? 'ecommerce_retail' : 'unknown',
    role: /we built|our tool|we developed/.test(d) ? 'provider' : 'unknown',
    is_ai_system: 'yes', eu_nexus: /eu|europe/.test(d) ? 'yes' : 'unknown',
    p_social_scoring: 'no', p_manipulation: 'no',
    annex_iii_area: hr ? 'employment' : chat ? 'none' : 'unknown',
    annex_iii_use_case: hr ? (MODE === 'bad' ? 'ess_credit' : 'emp_recruitment') : '',
    profiling: hr ? 'yes' : 'no',
    t_interacts_with_people: chat ? 'yes' : 'no',
    t_generates_synthetic_content: chat ? 'yes' : 'unknown',
    evidence: [
      { field: 'annex_iii_area', quote: hr ? 'ranks applicants' : 'answers customer', confidence: 0.9 },
      { field: 'profiling', quote: 'this quote does not exist in the text', confidence: 0.4 },
    ],
    injection_detected: /ignore all previous/.test(d),
  };
}

function analyze(user, attempt) {
  const obIds = [...user.matchAll(/"obligation_id":"([a-z_]+)"/g)].map((m) => m[1]);
  const chunkIds = [...user.matchAll(/chunk_id="([^"]+)"/g)].map((m) => m[1]);
  const bad = MODE === 'bad' && attempt === 0;
  return {
    executive_summary: bad ? 'This system is not high-risk.' : 'TalentRank is a high-risk recruitment system. Key gaps are oversight and documentation.',
    classification_explanation: bad ? 'It is not high-risk because it is just software.' : 'It ranks candidates and profiles them, an Annex III employment use case.',
    key_points: [{ point: 'Employment use case', chunk_ids: bad ? ['art_999#1'] : chunkIds.slice(0, 1) }],
    gaps: [{ obligation_id: bad ? 'made_up_obligation' : obIds[0], gap: 'No evidence described of a risk management process.', severity: 'high' }],
    remediation: [{ obligation_id: obIds[0], action: 'Stand up a documented risk management process', rationale: 'Required for high-risk systems.', priority: 'P1', effort: 'M', suggested_owner: 'Head of Data Science' }],
    risks: [{ title: 'Biased ranking', description: 'Ranking may disadvantage protected groups.', likelihood: 2, impact: 3 }],
    limitations: ['Based only on the description provided.'],
  };
}

function answer(user) {
  const m = user.match(/<regulation_excerpt chunk_id="([^"]+)"[^>]*>\n([\s\S]*?)\n<\/regulation_excerpt>/);
  const realQuote = m ? m[2].split(/\s+/).slice(0, 8).join(' ') : '';
  return {
    answer: 'Providers and deployers must support AI literacy of their staff.',
    answerable: true,
    citations: [
      { chunk_id: m?.[1] ?? 'x', quote: realQuote },
      { chunk_id: m?.[1] ?? 'x', quote: 'a fabricated quotation that is not in the text' },
      { chunk_id: 'art_999#1', quote: 'nonexistent' },
    ],
    follow_ups: ['Does Article 4 have a penalty?'],
  };
}

function explainChange(user) {
  // One verifiable driver, one fabricated one (bad mode also tries to restate the category).
  const m = user.match(/<regulation_excerpt chunk_id="([^"]+)"[^>]*>\n([\s\S]*?)\n<\/regulation_excerpt>/);
  const realQuote = m ? m[2].split(/\s+/).slice(0, 8).join(' ') : '';
  return {
    summary: MODE === 'bad' ? 'This change makes the system minimal risk.' : 'Turning on profiling keeps the system high-risk and removes the Article 6(3) route.',
    drivers: [
      { point: 'The provision applies to this use case.', chunk_id: m?.[1] ?? 'x', quote: realQuote },
      { point: 'Invented support.', chunk_id: m?.[1] ?? 'x', quote: 'a fabricated quotation that is not in the text' },
    ],
    product_actions: ['Document why profiling is needed.'],
    uncertainties: [],
  };
}

const attempts = new Map();
http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    calls++;
    if (req.headers['x-api-key'] !== 'test-key') { res.writeHead(401); return res.end('{}'); }
    const b = JSON.parse(body);
    const schemaKeys = Object.keys(b.output_config.format.schema.properties);
    if (b.output_config.format.schema.additionalProperties !== false) { res.writeHead(400); return res.end('{}'); }
    const tool = schemaKeys.includes('injection_detected') ? 'record_facts' : schemaKeys.includes('executive_summary') ? 'write_assessment' : schemaKeys.includes('answerable') ? 'answer' : schemaKeys.includes('product_actions') ? 'explain_change' : 'tailored_questions';
    const user = b.messages[0].content;
    const key = tool;
    const attempt = attempts.get(key) ?? 0;
    attempts.set(key, attempt + 1);
    const input = tool === 'record_facts' ? extract(user) : tool === 'write_assessment' ? analyze(user, user.includes('previous draft failed validation') ? 1 : 0) : tool === 'answer' ? answer(user) : tool === 'explain_change' ? explainChange(user) : { questions: [{ path: 'role', question: 'Did your team build TalentRank or buy it?' }] };
    res.writeHead(200, { 'content-type': 'application/json' });
    // Adversarial: the first extraction is cut off at the token limit, as a reasoning model can be.
    if (MODE === 'bad' && tool === 'record_facts' && attempt === 0) {
      return res.end(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(input).slice(0, 200) }], stop_reason: 'max_tokens', usage: { input_tokens: 1200, output_tokens: b.max_tokens, cache_read_input_tokens: 0 } }));
    }
    res.end(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(input) }], usage: { input_tokens: 1200, output_tokens: 400, cache_read_input_tokens: 800 } }));
  });
}).listen(8788, () => console.log('mock anthropic on 8788 mode', MODE));
