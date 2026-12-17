import { handleAnalyze, handleExtract } from './assess';
import { currentUser, deleteAccount, loginOptions, loginVerify, logout, registerOptions, registerVerify, requireUser } from './auth';
import { handleCopilot } from './copilot';
import type { Env } from './env';
import { cloudflarePlatform } from './platform';
import { HttpError, checkOrigin, errorResponse, json, readJson } from './http';
import { kbStatus, provision, purgeExpired, runMonitor, search, toc } from './regulation';
import { rateLimit, requireHuman, verifyTurnstile } from './security';
import { handleSimulate } from './simulate';
import { ABOUT_HTML, ABOUT_TOC } from './internal-content.generated';
import { redactForVisitor } from './redact';
import { publicAi, setPublicAi } from './usage';
import { ADMIN_LOGOUT_COOKIE, adminLogin, isAdmin, checkAllowance, commitUsage, d1UsageStore, identify, issueTicket, redeemTicket, usageSummary, type UsageContext, type UsageKind } from './usage';
import { appendEvents, deleteSystem, exportAccount, listWorkspace, putSystem } from './workspace';

type Handler = (req: Request, env: Env, params: Record<string, string>) => Promise<Response>;

const usageCtx = (env: Env): UsageContext => ({ env, store: d1UsageStore(env), cookieLedger: false });

function withCookies(res: Response, cookies: string[]): Response {
  for (const c of cookies) res.headers.append('set-cookie', c);
  return res;
}

/** Human check + visitor allowance around an AI feature; usage is recorded only on success. */
async function aiRoute(req: Request, env: Env, kind: UsageKind, run: (admin: boolean) => Promise<object>, opts: { ticket?: (body: unknown) => string | undefined } = {}) {
  const user = await currentUser(env, req);
  await requireHuman(env, req, Boolean(user));
  const ctx = usageCtx(env);
  const v = await identify(ctx, req);
  await checkAllowance(ctx, v, kind);
  const out = await run(v.admin);
  const extra = kind === 'assessment' ? { ticket: await issueTicket(ctx, v) } : {};
  const body = { ...out, ...extra };
  return withCookies(json(v.admin ? body : redactForVisitor(body)), await commitUsage(ctx, v, kind));
}

const routes: [string, RegExp, Handler][] = [
  // Public health is minimal; runtime details are for administrators only.
  ['GET', /^\/api\/health$/, async (req, env) => {
    const pub = { ok: true, service: 'proviso-api', ai: Boolean(env.ANTHROPIC_API_KEY), turnstile: Boolean(env.TURNSTILE_SECRET_KEY), accounts: true };
    if (!(await isAdmin(usageCtx(env), req))) return json(pub);
    return json({ ...pub, platform: 'cloudflare', semanticSearch: Boolean(env.VECTORS && env.AI), time: new Date().toISOString() });
  }],
  ['GET', /^\/api\/admin\/about$/, async (req, env) => {
    if (!(await isAdmin(usageCtx(env), req))) throw new HttpError(403, 'admin_only', 'This page is available to the administrator only.');
    return json({ toc: ABOUT_TOC, html: ABOUT_HTML, runtime: { platform: 'cloudflare', semanticSearch: Boolean(env.VECTORS && env.AI) } });
  }],

  // Human verification
  ['POST', /^\/api\/verify-human$/, async (req, env) => {
    const { token } = await readJson<{ token?: string }>(req, 4000);
    const setCookie = await verifyTurnstile(env, req, String(token ?? ''));
    return json({ ok: true }, 200, { 'set-cookie': setCookie });
  }],

  // Visitor allowances and administrator access
  ['GET', /^\/api\/usage$/, async (req, env) => {
    const ctx = usageCtx(env);
    const v = await identify(ctx, req);
    return withCookies(json({ ...(await usageSummary(ctx, v)), adminAvailable: Boolean(env.ADMIN_PASSPHRASE) }), v.setCookies);
  }],
  ['POST', /^\/api\/admin\/login$/, async (req, env) => {
    const { passphrase } = await readJson<{ passphrase?: string }>(req, 2000);
    return json({ admin: true }, 200, { 'set-cookie': await adminLogin(usageCtx(env), req, String(passphrase ?? '')) });
  }],
  ['GET', /^\/api\/admin\/settings$/, async (req, env) => {
    const ctx = usageCtx(env);
    if (!(await isAdmin(ctx, req))) throw new HttpError(403, 'admin_only', 'Administrator only.');
    return json({ publicAi: await publicAi(ctx) });
  }],
  ['POST', /^\/api\/admin\/settings$/, async (req, env) => {
    const ctx = usageCtx(env);
    if (!(await isAdmin(ctx, req))) throw new HttpError(403, 'admin_only', 'Administrator only.');
    const b = await readJson<{ publicAi?: boolean; hours?: number }>(req, 1000);
    return json({ publicAi: await setPublicAi(ctx, Boolean(b.publicAi), Number(b.hours ?? 24)) });
  }],
  ['POST', /^\/api\/admin\/logout$/, async () => json({ admin: false }, 200, { 'set-cookie': ADMIN_LOGOUT_COOKIE })],

  // Assessment workflow: one allowance covers the extraction and one analysis of that draft (ticket).
  ['POST', /^\/api\/assess\/extract$/, async (req, env) => {
    const body = await readJson(req, 80_000);
    return aiRoute(req, env, 'assessment', (admin) => handleExtract(env, cloudflarePlatform(env, { admin }), body as never));
  }],
  ['POST', /^\/api\/assess\/analyze$/, async (req, env) => {
    const body = await readJson<{ ticket?: string }>(req, 120_000);
    const user = await currentUser(env, req);
    await requireHuman(env, req, Boolean(user));
    const ctx = usageCtx(env);
    const v = await identify(ctx, req);
    const ticketed = v.admin || (await redeemTicket(ctx, v, body.ticket));
    if (!ticketed) await checkAllowance(ctx, v, 'assessment');
    const out = await handleAnalyze(env, cloudflarePlatform(env, { admin: v.admin }), body as never);
    return withCookies(json(v.admin ? out : redactForVisitor(out)), ticketed ? v.setCookies : await commitUsage(ctx, v, 'assessment'));
  }],

  // Copilot and live what-if explanations
  ['POST', /^\/api\/copilot$/, async (req, env) => {
    const body = await readJson(req, 20_000);
    return aiRoute(req, env, 'copilot', (admin) => handleCopilot(env, cloudflarePlatform(env, { admin }), body as never));
  }],
  ['POST', /^\/api\/simulate$/, async (req, env) => {
    const body = await readJson(req, 60_000);
    return aiRoute(req, env, 'simulation', (admin) => handleSimulate(env, cloudflarePlatform(env, { admin }), body as never));
  }],

  // Regulation explorer
  ['GET', /^\/api\/regulation\/status$/, async (_r, env) => json(await kbStatus(env), 200, { 'cache-control': 'public, max-age=300' })],
  ['GET', /^\/api\/regulation\/toc$/, async (_r, env) => json(await toc(env), 200, { 'cache-control': 'public, max-age=3600' })],
  ['GET', /^\/api\/regulation\/provision\/(?<id>[A-Za-z0-9_]+)$/, async (_r, env, p) => json(await provision(env, p.id), 200, { 'cache-control': 'public, max-age=3600' })],
  ['GET', /^\/api\/regulation\/search$/, async (req, env) => json(await search(env, new URL(req.url).searchParams.get('q') ?? ''))],

  // Auth (passkeys)
  ['GET', /^\/api\/auth\/me$/, async (req, env) => json({ user: await currentUser(env, req) })],
  ['POST', /^\/api\/auth\/register\/options$/, async (req, env) => {
    await requireHuman(env, req, false);
    await rateLimit(env, req, 'auth');
    return json(await registerOptions(env, await readJson(req, 4000)));
  }],
  ['POST', /^\/api\/auth\/register\/verify$/, async (req, env) => {
    const out = await registerVerify(env, await readJson(req, 20_000));
    return json({ user: out.user }, 200, { 'set-cookie': out.setCookie });
  }],
  ['POST', /^\/api\/auth\/login\/options$/, async (req, env) => {
    await rateLimit(env, req, 'auth');
    return json(await loginOptions(env));
  }],
  ['POST', /^\/api\/auth\/login\/verify$/, async (req, env) => {
    const out = await loginVerify(env, await readJson(req, 20_000));
    return json({ user: out.user }, 200, { 'set-cookie': out.setCookie });
  }],
  ['POST', /^\/api\/auth\/logout$/, async (req, env) => json({ ok: true }, 200, { 'set-cookie': await logout(env, req) })],

  // Workspace (signed-in only)
  ['GET', /^\/api\/workspace$/, async (req, env) => json(await listWorkspace(env, (await requireUser(env, req)).id))],
  ['PUT', /^\/api\/workspace\/systems\/(?<id>[A-Za-z0-9_-]+)$/, async (req, env, p) => json(await putSystem(env, (await requireUser(env, req)).id, p.id, await readJson(req, 260_000)))],
  ['DELETE', /^\/api\/workspace\/systems\/(?<id>[A-Za-z0-9_-]+)$/, async (req, env, p) => json(await deleteSystem(env, (await requireUser(env, req)).id, p.id))],
  ['POST', /^\/api\/workspace\/events$/, async (req, env) => json(await appendEvents(env, (await requireUser(env, req)).id, await readJson(req, 200_000)))],
  ['GET', /^\/api\/account\/export$/, async (req, env) => {
    const u = await requireUser(env, req);
    return json(await exportAccount(env, u.id, u.displayName), 200, { 'content-disposition': 'attachment; filename="proviso-account-export.json"' });
  }],
  ['DELETE', /^\/api\/account$/, async (req, env) => {
    const u = await requireUser(env, req);
    return json({ deleted: true }, 200, { 'set-cookie': await deleteAccount(env, u.id) });
  }],
];

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    try {
      checkOrigin(req, env);
      const url = new URL(req.url);
      for (const [method, re, handler] of routes) {
        if (req.method !== method) continue;
        const m = url.pathname.match(re);
        if (m) return await handler(req, env, (m.groups ?? {}) as Record<string, string>);
      }
      throw new HttpError(404, 'not_found', 'No such endpoint.');
    } catch (e) {
      return errorResponse(e);
    }
  },
  async scheduled(_c: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(Promise.all([runMonitor(env), purgeExpired(env)]));
  },
} satisfies ExportedHandler<Env>;
