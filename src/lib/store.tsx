import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { api } from './api';
import { uid } from './format';
import type { AISystem, AuditEvent } from './model';
import { buildSampleWorkspace } from './samples';
import { loadDemo } from './demo';

// Workspace store. Anonymous visitors: data lives only in this browser (localStorage).
// Signed-in users: the same data is mirrored to their account (Cloudflare D1), scoped by user.

const KEY = 'proviso.workspace.v2';

interface State {
  systems: AISystem[];
  events: AuditEvent[];
}

type Act =
  | { t: 'set'; state: State }
  | { t: 'upsert'; system: AISystem }
  | { t: 'remove'; id: string }
  | { t: 'event'; event: AuditEvent };

function reducer(s: State, a: Act): State {
  switch (a.t) {
    case 'set':
      return a.state;
    case 'upsert': {
      const i = s.systems.findIndex((x) => x.id === a.system.id);
      const systems = i >= 0 ? s.systems.map((x) => (x.id === a.system.id ? a.system : x)) : [a.system, ...s.systems];
      return { ...s, systems };
    }
    case 'remove':
      return { ...s, systems: s.systems.filter((x) => x.id !== a.id) };
    case 'event':
      return { ...s, events: [a.event, ...s.events].slice(0, 2000) };
  }
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (Array.isArray(p.systems)) return { systems: p.systems, events: p.events ?? [] };
    }
  } catch {
    /* storage unavailable or corrupted: start empty */
  }
  return { systems: [], events: [] };
}

async function sha256(s: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
}

export interface User {
  id: string;
  displayName: string;
}

interface Ctx extends State {
  user: User | null;
  setUser: (u: User | null) => void;
  sync: 'local' | 'syncing' | 'synced' | 'error';
  get: (id: string) => AISystem | undefined;
  save: (system: AISystem, event?: { type: AuditEvent['type']; summary: string; payload?: Record<string, unknown> }) => void;
  remove: (id: string) => void;
  log: (e: { type: AuditEvent['type']; summary: string; systemId?: string; systemName?: string; payload?: Record<string, unknown> }) => void;
  loadSamples: () => void;
  clearAll: () => void;
  importData: (data: { systems: AISystem[]; events?: AuditEvent[] }) => void;
  verifyChain: () => Promise<{ ok: boolean; checked: number; brokenAt?: string }>;
}

const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, load);
  const [user, setUser] = useState<User | null>(null);
  const [sync, setSync] = useState<Ctx['sync']>('local');
  const chain = useRef<Promise<void>>(Promise.resolve());
  const lastHash = useRef<string | null>(state.events[0]?.hash ?? null);
  const pending = useRef<Map<string, AISystem>>(new Map());
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* quota exceeded: keep in memory */
    }
  }, [state]);

  // Restore session.
  useEffect(() => {
    api.me().then((r) => setUser(r.user)).catch(() => {});
  }, []);

  // On sign-in: pull the account workspace, upload local-only systems.
  useEffect(() => {
    if (!user) {
      setSync('local');
      return;
    }
    let cancelled = false;
    setSync('syncing');
    api
      .workspace()
      .then(async (ws) => {
        if (cancelled) return;
        const remote = ws.systems as AISystem[];
        const ids = new Set(remote.map((s) => s.id));
        const localOnly = state.systems.filter((s) => !ids.has(s.id));
        for (const s of localOnly) await api.putSystem(s.id, s);
        const merged = [...remote, ...localOnly].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        const remoteEvents = (ws.events as AuditEvent[]) ?? [];
        const evIds = new Set(remoteEvents.map((e) => e.id));
        const localEvents = state.events.filter((e) => !evIds.has(e.id));
        if (localEvents.length) await api.pushEvents(localEvents.slice(0, 100));
        const events = [...localEvents, ...remoteEvents].sort((a, b) => b.ts.localeCompare(a.ts));
        lastHash.current = events[0]?.hash ?? null;
        dispatch({ t: 'set', state: { systems: merged, events } });
        setSync('synced');
      })
      .catch(() => !cancelled && setSync('error'));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const flush = useCallback(() => {
    const items = [...pending.current.values()];
    pending.current.clear();
    if (!items.length) return;
    setSync('syncing');
    Promise.all(items.map((s) => api.putSystem(s.id, s)))
      .then(() => setSync('synced'))
      .catch(() => setSync('error'));
  }, []);

  const log: Ctx['log'] = useCallback(
    (e) => {
      chain.current = chain.current.then(async () => {
        const base = { id: uid('e_'), ts: new Date().toISOString(), type: e.type, systemId: e.systemId, systemName: e.systemName, summary: e.summary, payload: e.payload ?? {}, prevHash: lastHash.current };
        const hash = await sha256(JSON.stringify(base));
        const event: AuditEvent = { ...base, hash };
        lastHash.current = hash;
        dispatch({ t: 'event', event });
        if (user) api.pushEvents([event]).catch(() => setSync('error'));
      });
    },
    [user],
  );

  const save: Ctx['save'] = useCallback(
    (system, event) => {
      const s = { ...system, updatedAt: new Date().toISOString() };
      dispatch({ t: 'upsert', system: s });
      if (event) log({ ...event, systemId: s.id, systemName: s.name });
      if (user) {
        pending.current.set(s.id, s);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(flush, 800);
      }
    },
    [user, log, flush],
  );

  const remove: Ctx['remove'] = useCallback(
    (id) => {
      const s = state.systems.find((x) => x.id === id);
      dispatch({ t: 'remove', id });
      if (s) log({ type: 'system_deleted', summary: `Deleted ${s.name}`, systemId: id, systemName: s.name });
      if (user) api.deleteSystem(id).catch(() => setSync('error'));
    },
    [state.systems, user, log],
  );

  const loadingSamples = useRef(false);
  const loadSamples = useCallback(() => {
    if (loadingSamples.current) return;
    loadingSamples.current = true;
    // Demo analyses are attached to samples, so wait for that chunk (already prefetched after first render).
    loadDemo().then(() => {
      const samples = buildSampleWorkspace();
      for (const s of samples) save(s, { type: 'system_created', summary: `Loaded sample system ${s.name}`, payload: { sample: true, category: s.result.category } });
      loadingSamples.current = false;
    });
  }, [save]);

  const clearAll = useCallback(() => {
    for (const s of state.systems) if (user) api.deleteSystem(s.id).catch(() => {});
    lastHash.current = null;
    dispatch({ t: 'set', state: { systems: [], events: [] } });
  }, [state.systems, user]);

  const importData: Ctx['importData'] = useCallback(
    (data) => {
      for (const s of data.systems) save(s);
      log({ type: 'workspace_imported', summary: `Imported ${data.systems.length} system(s) from a file` });
    },
    [save, log],
  );

  const verifyChain = useCallback(async () => {
    const ordered = [...state.events].reverse();
    let prev: string | null = ordered[0]?.prevHash ?? null;
    for (const e of ordered) {
      const { hash, ...rest } = e;
      if (rest.prevHash !== prev) return { ok: false, checked: ordered.length, brokenAt: e.id };
      const h = await sha256(JSON.stringify({ id: rest.id, ts: rest.ts, type: rest.type, systemId: rest.systemId, systemName: rest.systemName, summary: rest.summary, payload: rest.payload, prevHash: rest.prevHash }));
      if (h !== hash) return { ok: false, checked: ordered.length, brokenAt: e.id };
      prev = hash;
    }
    return { ok: true, checked: ordered.length };
  }, [state.events]);

  const value = useMemo<Ctx>(
    () => ({ ...state, user, setUser, sync, get: (id) => state.systems.find((s) => s.id === id), save, remove, log, loadSamples, clearAll, importData, verifyChain }),
    [state, user, sync, save, remove, log, loadSamples, clearAll, importData, verifyChain],
  );
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error('useStore outside provider');
  return c;
}
