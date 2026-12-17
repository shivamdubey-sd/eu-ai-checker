import type { Env } from './env';
import { chunksForProvisions, hybridSearch, type Chunk } from './retrieval';
import { llmBudget } from './security';

/** Storage and retrieval capabilities the assessment and copilot handlers need.
 *  Implemented by Cloudflare (D1, KV, Vectorize) and by an in-memory fallback (Vercel). */
export interface Platform {
  name: 'cloudflare' | 'vercel';
  cacheGet(key: string): Promise<unknown | null>;
  cachePut(key: string, value: string, ttlSeconds: number): Promise<void>;
  budget(calls?: number): Promise<void>;
  chunksForProvisions(ids: string[], perId?: number): Promise<Chunk[]>;
  hybridSearch(query: string, k?: number): Promise<{ chunks: Chunk[]; methods: string[] }>;
}

export function cloudflarePlatform(env: Env, opts: { admin?: boolean } = {}): Platform {
  return {
    name: 'cloudflare',
    cacheGet: (key) => env.CACHE.get(key, 'json'),
    cachePut: (key, value, ttl) => env.CACHE.put(key, value, { expirationTtl: ttl }),
    budget: (calls) => llmBudget(env, calls, opts.admin),
    chunksForProvisions: (ids, perId) => chunksForProvisions(env, ids, perId),
    hybridSearch: (q, k) => hybridSearch(env, q, k),
  };
}
