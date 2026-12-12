import type { Env } from './env';
import { HttpError } from './http';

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
  'claude-haiku-5-5': [0.1, 0.5, 0.01, 0.125],
  'claude-sonnet-5-5': [2, 10, 0.1, 2.5],
};

/**
 * Call Claude with a single forced tool so the response is always structured JSON
 * matching the tool's input_schema. The static system prompt is marked for prompt caching.
 */
export async function callTool<T>(
  env: Env,
  opts: { model: string; system: string; user: string; tool: ToolDef; maxTokens: number; temperature?: number },
): Promise<LlmCall<T>> {
  if (!env.ANTHROPIC_API_KEY) throw new HttpError(503, 'ai_unavailable', 'AI analysis is not configured on this deployment yet. Rule-based classification still works.');
  const body = {
    model: opts.model,
    max_tokens: opts.maxTokens,
    temperature: opts.temperature ?? 0,
    system: [{ type: 'text', text: opts.system, cache_control: { type: 'ephemeral' } }],
    tools: [opts.tool],
    tool_choice: { type: 'tool', name: opts.tool.name },
    messages: [{ role: 'user', content: opts.user }],
  };
  const base = env.ANTHROPIC_BASE_URL ?? 'https://api.anthropic.com';
  let lastErr = '';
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
        throw new HttpError(502, 'ai_error', 'The AI service rejected the request.');
      }
      const data = (await r.json()) as {
        content: { type: string; name?: string; input?: unknown }[];
        usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
        stop_reason?: string;
      };
      const block = data.content.find((c) => c.type === 'tool_use' && c.name === opts.tool.name);
      if (!block) throw new HttpError(502, 'ai_bad_output', 'The AI response did not include structured output.');
      const u = data.usage;
      const usage = { input: u.input_tokens, output: u.output_tokens, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 };
      const p = PRICES[opts.model] ?? [3, 15, 0.3, 3.75];
      const costUsd = (usage.input * p[0] + usage.output * p[1] + usage.cacheRead * p[2] + usage.cacheWrite * p[3]) / 1e6;
      return { output: block.input as T, model: opts.model, usage, latencyMs: Date.now() - t0, costUsd };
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
