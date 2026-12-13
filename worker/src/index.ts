import { handleAnalyze, handleExtract } from './assess';
import { currentUser, deleteAccount, loginOptions, loginVerify, logout, registerOptions, registerVerify, requireUser } from './auth';
import { handleCopilot } from './copilot';
import type { Env } from './env';
import { cloudflarePlatform } from './platform';
import { HttpError, checkOrigin, errorResponse, json, readJson } from './http';
import { kbStatus, provision, purgeExpired, runMonitor, search, toc } from './regulation';
import { rateLimit, requireHuman, verifyTurnstile } from './security';
import { appendEvents, deleteSystem, exportAccount, listWorkspace, putSystem } from './workspace';

type Handler = (req: Request, env: Env, params: Record<string, string>) => Promise<Response>;

const routes: [string, RegExp, Handler][] = [
  ['GET', /^\/api\/health$/, async (_r, env) => json({ ok: true, service: 'proviso-api', ai: Boolean(env.ANTHROPIC_API_KEY), turnstile: Boolean(env.TURNSTILE_SECRET_KEY), semanticSearch: Boolean(env.VECTORS && env.AI), time: new Date().toISOString() })],

  // Human verification
  ['POST', /^\/api\/verify-human$/, async (req, env) => {
    const { token } = await readJson<{ token?: string }>(req, 4000);
    const setCookie = await verifyTurnstile(env, req, String(token ?? ''));
    return json({ ok: true }, 200, { 'set-cookie': setCookie });
  }],

  // Assessment workflow
  ['POST', /^\/api\/assess\/extract$/, async (req, env) => {
    const user = await currentUser(env, req);
    await requireHuman(env, req, Boolean(user));
    await rateLimit(env, req, 'assess', user?.id);
    return json(await handleExtract(env, cloudflarePlatform(env), await readJson(req, 80_000)));
  }],
  ['POST', /^\/api\/assess\/analyze$/, async (req, env) => {
    const user = await currentUser(env, req);
    await requireHuman(env, req, Boolean(user));
    await rateLimit(env, req, 'assess', user?.id);
    return json(await handleAnalyze(env, cloudflarePlatform(env), await readJson(req, 120_000)));
  }],

  // Copilot
  ['POST', /^\/api\/copilot$/, async (req, env) => {
    const user = await currentUser(env, req);
    await requireHuman(env, req, Boolean(user));
    await rateLimit(env, req, 'copilot', user?.id);
    return json(await handleCopilot(env, cloudflarePlatform(env), await readJson(req, 20_000)));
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
