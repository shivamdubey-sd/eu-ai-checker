import type { Env } from './env';
import { HttpError } from './http';

// Previous-generation models used only if the configured model is rejected for this API key.
const FALLBACK: Record<string, string> = { 'claude-sonnet-5-5': 'claude-sonnet-4-6', 'claude-haiku-5-5': 'claude-haiku-4-5-20251001' };

export interface ToolDef {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

export interface LlmCall<T> {
  output: T;
  model: string;
  usage: { input: number; output: number; cacheRead: number; cacheWrite: number };
  latencyMs: number;
  costUsd: number;
}

// USD per million tokens [input, output, cache read, cache write 5m], per the Claude pricing page (Dec 2026).
const PRICES: Record<string, [number, number, number, number]> = {
  'claude-sonnet-4-6': [3, 15, 0.3, 3.75],
  'claude-haiku-4-5-20251001': [1, 5, 0.1, 1.25],
  'claude-haiku-5-5': [0.1, 0.5, 0.01, 0.125],
  'claude-sonnet-5-5': [2, 10, 0.1, 2.5],
};

/** Structured outputs accept a strict JSON-schema subset: closed objects with every property
 *  required, and no numeric or length bounds (those are enforced by server-side validation). */
export function strictSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(strictSchema);
  if (!node || typeof node !== 'object') return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node)) {
    if (['maxItems', 'minimum', 'maximum', 'minLength', 'maxLength'].includes(k)) continue;
    out[k] = strictSchema(v);
  }
  if (out.type === 'object' && out.properties) {
    out.additionalProperties = false;
    out.required = Object.keys(out.properties as object);
  }
  return out;
}

/**
 * Call Claude with JSON-schema structured output so the response is always structured JSON
 * matching the tool's input_schema. The static system prompt is marked for prompt caching.
 */
export async function callTool<T>(
  env: Env,
  opts: { model: string; system: string; user: string; tool: ToolDef; maxTokens: number },
): Promise<LlmCall<T>> {
  if (!env.ANTHROPIC_API_KEY) throw new HttpError(503, 'ai_unavailable', 'AI analysis is not configured on this deployment yet. Rule-based classification still works.');
  const body: Record<string, unknown> = {
    model: opts.model,
    max_tokens: opts.maxTokens,
    system: [{ type: 'text', text: opts.system, cache_control: { type: 'ephemeral' } }],
    output_config: { format: { type: 'json_schema', schema: strictSchema(opts.tool.input_schema) } },
    messages: [{ role: 'user', content: opts.user }],
  };
  const base = env.ANTHROPIC_BASE_URL ?? 'https://api.anthropic.com';
  let lastErr = '';
  let grown = false;
  for (let attempt = 0; attempt < 2; attempt++) {
    const t0 = Date.now();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 90_000);
    try {
      const r = await fetch(`${base}/v1/messages`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify(body),
      });
      if (r.status === 429 || r.status >= 500) {
        lastErr = `upstream ${r.status}`;
        await new Promise((res) => setTimeout(res, 800 * (attempt + 1)));
        continue;
      }
      if (!r.ok) {
        const txt = await r.text();
        console.error('anthropic error', r.status, txt.slice(0, 500));
        const fb = FALLBACK[body.model as string];
        if ((r.status === 404 || (r.status === 400 && /model/i.test(txt))) && fb) {
          body.model = fb; // model unavailable to this key: degrade to the previous generation
          attempt--;
          continue;
        }
        if (/credit balance|billing/i.test(txt)) throw new HttpError(503, 'ai_billing', 'AI analysis is temporarily unavailable. Rule-based classification still works.');
        throw new HttpError(502, 'ai_error', 'The AI service rejected the request.');
      }
      const data = (await r.json()) as {
        content: { type: string; text?: string }[];
        usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
        stop_reason?: string;
      };
      const text = data.content.filter((c) => c.type === 'text').map((c) => c.text ?? '').join('');
      let parsed: T;
      try {
        parsed = JSON.parse(text) as T;
      } catch {
        console.error('structured output parse failed', body.model, data.stop_reason, text.length);
        // Truncated (the token budget also covers any model reasoning): retry once with a larger budget.
        if (!grown) {
          grown = true;
          body.max_tokens = Math.min(Number(body.max_tokens) * 2, 8000);
          if (data.stop_reason !== 'max_tokens' && FALLBACK[body.model as string]) body.model = FALLBACK[body.model as string];
          attempt--;
          continue;
        }
        throw new HttpError(502, 'ai_bad_output', 'The AI response was incomplete. Try again.');
      }
      const u = data.usage;
      const usage = { input: u.input_tokens, output: u.output_tokens, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 };
      const p = PRICES[body.model as string] ?? [3, 15, 0.3, 3.75];
      const costUsd = (usage.input * p[0] + usage.output * p[1] + usage.cacheRead * p[2] + usage.cacheWrite * p[3]) / 1e6;
      return { output: parsed, model: body.model as string, usage, latencyMs: Date.now() - t0, costUsd };
    } catch (e) {
      if (e instanceof HttpError) throw e;
      lastErr = e instanceof Error ? e.message : String(e);
    } finally {
      clearTimeout(timer);
    }
  }
  console.error('anthropic retry exhausted', lastErr);
  throw new HttpError(503, 'ai_unavailable', 'The AI service is busy. Try again in a minute.');
}
