export interface Env {
  DB: D1Database;
  CACHE: KVNamespace;
  VECTORS?: VectorizeIndex;
  AI?: Ai;
  APP_ORIGIN: string;
  RP_ID: string;
  MODEL_FAST: string;
  MODEL_SMART: string;
  DAILY_LLM_CAP: string;
  PER_IP_DAILY_ASSESS: string;
  PER_IP_DAILY_COPILOT: string;
  RETENTION_DAYS: string;
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_BASE_URL?: string; // test override only
  TURNSTILE_SECRET_KEY?: string;
  SESSION_SECRET?: string;
  N8N_WEBHOOK_URL?: string;
  ADMIN_PASSPHRASE?: string;
  ADMIN_DAILY_LLM_CAP?: string;
}
