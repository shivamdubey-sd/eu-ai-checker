import type { ClassificationResult, FactMeta, Facts, MissingFact } from '@shared/engine/types';
import type { AssessmentDraft } from '@shared/engine/validation';
import type { SourceRef, TraceStep } from './model';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

// Human verification: a Turnstile token is exchanged once for a 1-hour HttpOnly cookie.
let tokenProvider: (() => Promise<string>) | null = null;
let verifiedUntil = 0;
export function registerTurnstile(fn: (() => Promise<string>) | null) {
  tokenProvider = fn;
}

async function ensureHuman(force = false) {
  if (!force && Date.now() < verifiedUntil) return;
  const token = tokenProvider ? await tokenProvider() : 'dev';
  await raw('/api/verify-human', { method: 'POST', body: JSON.stringify({ token }) });
  verifiedUntil = Date.now() + 55 * 60 * 1000;
}

async function raw<T>(path: string, init: RequestInit = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(path, { ...init, credentials: 'same-origin', headers: { 'content-type': 'application/json', ...(init.headers ?? {}) } });
  } catch {
    throw new ApiError(0, 'network', 'Could not reach the Proviso service. Check your connection and try again.');
  }
  const ct = r.headers.get('content-type') ?? '';
  const body = ct.includes('json') ? await r.json() : null;
  if (!r.ok) {
    const e = body?.error;
    throw new ApiError(r.status, e?.code ?? 'error', e?.message ?? `Request failed (${r.status}).`);
  }
  return body as T;
}

/** Calls an endpoint that needs human verification; re-verifies once if the cookie expired. */
async function guarded<T>(path: string, body: unknown): Promise<T> {
  await ensureHuman();
  try {
    return await raw<T>(path, { method: 'POST', body: JSON.stringify(body) });
  } catch (e) {
    if (e instanceof ApiError && e.code === 'verification_required') {
      await ensureHuman(true);
      return raw<T>(path, { method: 'POST', body: JSON.stringify(body) });
    }
    throw e;
  }
}

export interface ExtractResponse {
  ticket?: string;
  facts: Facts;
  meta: Record<string, FactMeta>;
  summary: string;
  injectionDetected: boolean;
  result: ClassificationResult;
  questions: (MissingFact & { generic?: string })[];
  trace: TraceStep[];
}

export interface AnalyzeResponse {
  result: ClassificationResult;
  analysis: AssessmentDraft;
  validation: { issues: string[]; removed: Record<string, number>; contradictsEngine: boolean };
  sources: SourceRef[];
  costUsd: number;
  trace: TraceStep[];
}

export interface CopilotResponse {
  answer: string;
  answerable: boolean;
  citations: { chunk_id: string; quote: string; label: string; title: string; binding: string; url: string }[];
  rejected: number;
  followUps?: string[];
  sources: { chunk_id: string; label: string; title: string; binding: string }[];
  trace?: TraceStep[];
  cached?: boolean;
  costUsd?: number;
}

export type UsageKind = 'assessment' | 'copilot' | 'simulation';
export interface UsageSummary {
  window: string;
  admin: boolean;
  adminAvailable: boolean;
  publicAi: { enabled: boolean; until: string | null };
  usage: Record<UsageKind, { limit: number; used: number; remaining: number; resetsAt: string | null }>;
}

export interface SimulateResponse {
  delta: { before: { category: string; determination: string; headline: string }; after: { category: string; determination: string; headline: string }; added: { id: string; title: string }[]; removed: { id: string; title: string }[] };
  explanation: { summary: string; drivers: { point: string; quote: string; chunk_id: string; label: string; url: string }[]; productActions: string[]; uncertainties: string[]; rejected: number } | null;
  note?: string;
  costUsd?: number;
  cached?: boolean;
  trace: TraceStep[];
}

// Listeners refresh visitor allowance meters after any AI call.
const usageListeners = new Set<() => void>();
export function onUsageChange(fn: () => void) {
  usageListeners.add(fn);
  return () => void usageListeners.delete(fn);
}
const notifyUsage = () => usageListeners.forEach((f) => f());
async function metered<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } finally {
    notifyUsage();
  }
}

export const api = {
  health: () => raw<{ ok: boolean; ai: boolean; turnstile: boolean; accounts: boolean; semanticSearch?: boolean; platform?: string }>('/api/health'),
  adminAbout: () => raw<{ toc: [string, string][]; html: string; runtime: { platform: string; semanticSearch: boolean } }>('/api/admin/about'),
  extract: (description: string, previous?: { facts: Facts; meta: Record<string, FactMeta> } | null) => metered(guarded<ExtractResponse>('/api/assess/extract', { description, previous })),
  analyze: (description: string, facts: Facts, meta: Record<string, FactMeta>, ticket?: string) => metered(guarded<AnalyzeResponse>('/api/assess/analyze', { description, facts, meta, ticket })),
  copilot: (question: string, context: { systemName: string; category: string; purpose: string; obligations: string[] } | null) => metered(guarded<CopilotResponse>('/api/copilot', { question, context })),
  simulate: (before: Facts, after: Facts, change: string) => metered(guarded<SimulateResponse>('/api/simulate', { before, after, change })),
  usage: () => raw<UsageSummary>('/api/usage'),
  adminLogin: async (passphrase: string) => {
    const r = await raw<{ admin: boolean }>('/api/admin/login', { method: 'POST', body: JSON.stringify({ passphrase }) });
    notifyUsage();
    return r;
  },
  adminSettings: () => raw<{ publicAi: { enabled: boolean; until: string | null } }>('/api/admin/settings'),
  setPublicAi: async (enabled: boolean, hours: number) => {
    const r = await raw<{ publicAi: { enabled: boolean; until: string | null } }>('/api/admin/settings', { method: 'POST', body: JSON.stringify({ publicAi: enabled, hours }) });
    notifyUsage();
    return r;
  },
  adminLogout: async () => {
    const r = await raw<{ admin: boolean }>('/api/admin/logout', { method: 'POST', body: '{}' });
    notifyUsage();
    return r;
  },
  kbStatus: () => raw<{ meta: Record<string, string>; counts: Record<string, number>; monitor: { checked_at: string; status: string; detail: string } | null; semanticSearch: boolean }>('/api/regulation/status'),
  toc: () => raw<{ items: { provision_id: string; kind: string; number: string; title: string; amended: number }[] }>('/api/regulation/toc'),
  provision: (id: string) => raw<{ id: string; kind: string; number: string; title: string; binding: string; url: string; version: string; amended: boolean; paragraphs: { chunk_id: string; paragraph: string | null; text: string; amended: boolean }[] }>(`/api/regulation/provision/${encodeURIComponent(id)}`),
  search: (q: string) => raw<{ results: { chunk_id: string; provision_id: string; label: string; title: string; excerpt: string; binding: string }[]; methods: string[] }>(`/api/regulation/search?q=${encodeURIComponent(q)}`),
  // auth + sync
  me: () => raw<{ user: { id: string; displayName: string } | null }>('/api/auth/me'),
  registerOptions: async (displayName: string) => {
    await ensureHuman();
    return raw<{ challengeId: string; options: unknown }>('/api/auth/register/options', { method: 'POST', body: JSON.stringify({ displayName }) });
  },
  registerVerify: (challengeId: string, response: unknown) => raw<{ user: { id: string; displayName: string } }>('/api/auth/register/verify', { method: 'POST', body: JSON.stringify({ challengeId, response }) }),
  loginOptions: () => raw<{ challengeId: string; options: unknown }>('/api/auth/login/options', { method: 'POST', body: '{}' }),
  loginVerify: (challengeId: string, response: unknown) => raw<{ user: { id: string; displayName: string } }>('/api/auth/login/verify', { method: 'POST', body: JSON.stringify({ challengeId, response }) }),
  logout: () => raw('/api/auth/logout', { method: 'POST', body: '{}' }),
  workspace: () => raw<{ systems: unknown[]; events: unknown[] }>('/api/workspace'),
  putSystem: (id: string, data: unknown) => raw(`/api/workspace/systems/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteSystem: (id: string) => raw(`/api/workspace/systems/${id}`, { method: 'DELETE' }),
  pushEvents: (events: unknown[]) => raw('/api/workspace/events', { method: 'POST', body: JSON.stringify(events) }),
  deleteAccount: () => raw('/api/account', { method: 'DELETE' }),
};
