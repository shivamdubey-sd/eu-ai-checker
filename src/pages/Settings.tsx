import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { Download, KeyRound, LogOut, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useAllowance } from '@/components/Allowance';
import { Button, Field, InfoNote, PageHeader, Panel, inputCls } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import type { AISystem } from '@/lib/model';
import { useStore } from '@/lib/store';

export default function Settings() {
  const { user, setUser, systems, events, clearAll, importData, loadSamples, sync } = useStore();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'brand' | 'warn'; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [accounts, setAccounts] = useState<boolean | null>(null);
  const allowance = useAllowance();
  const [pass, setPass] = useState('');
  useEffect(() => {
    api.health().then((h) => setAccounts(h.platform !== 'vercel')).catch(() => setAccounts(false));
  }, []);

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      const text = e instanceof ApiError ? e.message : e instanceof Error && e.name === 'NotAllowedError' ? 'The passkey prompt was cancelled.' : 'That did not work. Try again.';
      setMsg({ tone: 'warn', text });
    } finally {
      setBusy(null);
    }
  };

  const register = () =>
    run('register', async () => {
      const { challengeId, options } = await api.registerOptions(name.trim());
      const response = await startRegistration({ optionsJSON: options as Parameters<typeof startRegistration>[0]['optionsJSON'] });
      const r = await api.registerVerify(challengeId, response);
      setUser(r.user);
      setMsg({ tone: 'brand', text: 'Account created. Your workspace now syncs to it.' });
    });
  const login = () =>
    run('login', async () => {
      const { challengeId, options } = await api.loginOptions();
      const response = await startAuthentication({ optionsJSON: options as Parameters<typeof startAuthentication>[0]['optionsJSON'] });
      const r = await api.loginVerify(challengeId, response);
      setUser(r.user);
      setMsg({ tone: 'brand', text: `Signed in as ${r.user.displayName}.` });
    });

  const exportLocal = () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), systems, events }, null, 2)], { type: 'application/json' });
    Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'proviso-workspace.json' }).click();
  };
  const onImport = async (f: File) => {
    try {
      const data = JSON.parse(await f.text());
      if (!Array.isArray(data.systems) || !data.systems.every((s: AISystem) => s.id && s.facts && s.result)) throw new Error('bad');
      importData(data);
      setMsg({ tone: 'brand', text: `Imported ${data.systems.length} system(s).` });
    } catch {
      setMsg({ tone: 'warn', text: 'That file is not a Proviso workspace export.' });
    }
  };

  return (
    <>
      <PageHeader title="Account and data" description="Decide where your workspace lives. Without an account, everything stays in this browser." />
      {msg && <div className="mb-4"><InfoNote tone={msg.tone}>{msg.text}</InfoNote></div>}
      <div className="grid lg:grid-cols-2 gap-5 items-start">
        <Panel title="Account">
          {user ? (
            <div className="flex flex-col gap-4">
              <p className="text-[14.5px]">Signed in as <strong>{user.displayName}</strong>. Status: {sync === 'synced' ? 'all changes saved' : sync === 'syncing' ? 'saving…' : sync === 'error' ? 'some changes could not sync; they are kept in this browser' : 'local'}.</p>
              <div className="flex flex-wrap gap-2">
                <a href="/api/account/export" className="inline-flex items-center gap-2 h-10 px-4 text-[14.5px] font-semibold rounded-[var(--radius-control)] border border-line-strong hover:border-ink-2"><Download className="size-4" />Export account data</a>
                <Button icon={<LogOut className="size-4" />} onClick={() => run('logout', async () => { await api.logout(); setUser(null); })}>Sign out</Button>
              </div>
              <div className="pt-4 border-t border-line">
                <div className="font-semibold text-[14px]">Delete account</div>
                <p className="text-[13.5px] text-ink-2 mt-1">Permanently deletes your account, passkeys, saved systems and audit events from our database. This cannot be undone. Data in this browser is not affected.</p>
                <Button className="mt-3" variant="danger" loading={busy === 'delete'} icon={<Trash2 className="size-4" />} onClick={() => confirm('Permanently delete your account and all server-side data?') && run('delete', async () => { await api.deleteAccount(); setUser(null); setMsg({ tone: 'brand', text: 'Your account and all server-side data were deleted.' }); })}>Delete account and data</Button>
              </div>
            </div>
          ) : accounts === false ? (
            <div className="flex flex-col gap-3 text-[14px] text-ink-2">
              <p>Accounts and cross-device sync are not enabled on this deployment yet. Your workspace is saved in this browser, and you can move it with Export and Import.</p>
              <p className="text-[13px] text-muted">When cloud storage is enabled you will be able to sign in with a passkey, with no password and no email address.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <p className="text-[14px] text-ink-2">Sign in with a passkey to save your workspace and use it on other devices. No password, and no email address is collected. Passkeys sync through iCloud Keychain, Google Password Manager or your password manager.</p>
              <Field label="Workspace name" hint="Shown to you only, for example your team or company.">
                <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme AI governance" />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" loading={busy === 'register'} disabled={name.trim().length < 2} onClick={register} icon={<KeyRound className="size-4" />}>Create account with a passkey</Button>
                <Button loading={busy === 'login'} onClick={login}>Sign in with an existing passkey</Button>
              </div>
              <p className="text-[12.5px] text-muted">Accounts inactive for 12 months are deleted automatically.</p>
            </div>
          )}
        </Panel>

        <Panel title="Data in this browser">
          <p className="text-[14px] text-ink-2">{systems.length} system(s) and {events.length} audit event(s) are stored in this browser’s local storage.</p>
          <div className="flex flex-wrap gap-2 mt-4">
            <Button onClick={exportLocal} icon={<Download className="size-4" />}>Export workspace</Button>
            <Button onClick={() => file.current?.click()} icon={<Upload className="size-4" />}>Import workspace</Button>
            <input ref={file} type="file" accept="application/json" className="hidden" onChange={(e) => e.target.files?.[0] && onImport(e.target.files[0])} />
            {!systems.length && <Button onClick={loadSamples}>Load sample workspace</Button>}
          </div>
          <div className="pt-4 mt-4 border-t border-line">
            <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => confirm(user ? 'Remove all systems from this workspace, including your synced account copy?' : 'Remove all systems and audit events from this browser?') && clearAll()}>Clear workspace</Button>
          </div>
        </Panel>

        <Panel title="Live AI usage">
          {allowance ? (
            <>
              <dl className="grid grid-cols-3 gap-3 text-[13.5px]">
                {(['assessment', 'copilot', 'simulation'] as const).map((k) => (
                  <div key={k}>
                    <dt className="text-muted">{k === 'assessment' ? 'Assessments' : k === 'copilot' ? 'Copilot' : 'Change explanations'}</dt>
                    <dd className="font-display text-[22px] font-bold tabular">{allowance.admin ? '∞' : `${allowance.usage[k].remaining}/${allowance.usage[k].limit}`}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-[13px] text-ink-2 mt-3">This public demo allows each visitor one live assessment, three Copilot questions and one AI change explanation per 24 hours, under a global daily cap. Samples, the simulator, the regulation explorer and reports are unlimited.</p>
              {allowance.adminAvailable && (
                <div className="pt-4 mt-4 border-t border-line">
                  {allowance.admin ? (
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-brand"><ShieldCheck className="size-4" /> Administrator access on this browser</span>
                      <Button size="sm" variant="ghost" loading={busy === 'adminout'} onClick={() => run('adminout', async () => { await api.adminLogout(); })}>Sign out of admin</Button>
                    </div>
                  ) : (
                    <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); run('admin', async () => { await api.adminLogin(pass); setPass(''); setMsg({ tone: 'brand', text: 'Administrator access enabled on this browser for 30 days.' }); }); }}>
                      <Field label="Administrator passphrase">
                        <input type="password" autoComplete="current-password" className={`${inputCls} w-64`} value={pass} onChange={(e) => setPass(e.target.value)} />
                      </Field>
                      <Button type="submit" loading={busy === 'admin'} disabled={pass.length < 8}>Unlock</Button>
                    </form>
                  )}
                </div>
              )}
            </>
          ) : (
            <p className="text-[14px] text-ink-2">Usage information is unavailable right now.</p>
          )}
        </Panel>

        <Panel title="How your data is handled" className="lg:col-span-2">
          <ul className="grid md:grid-cols-2 gap-x-8 gap-y-3 text-[14px] text-ink-2">
            <li><strong className="text-ink">Descriptions you submit</strong> go to our API, which sends them to Anthropic’s Claude models to extract facts and draft analysis. Our servers do not store them unless you are signed in and save the system.</li>
            <li><strong className="text-ink">Caching.</strong> To control cost, the structured facts extracted from an identical description are cached for up to 30 days under a one-way hash of the text.</li>
            <li><strong className="text-ink">Isolation.</strong> Saved data is stored in Cloudflare D1 and every query is scoped to your account ID from your session. No other user can read it.</li>
            <li><strong className="text-ink">Abuse protection</strong> uses daily allowances keyed by a salted hash of your IP address and a signed, first-party visitor cookie (plus Cloudflare Turnstile where enabled). No tracking or analytics cookies.</li>
            <li><strong className="text-ink">Do not enter personal data</strong> about individuals in descriptions. Describe the system, not the people it affects.</li>
            <li><strong className="text-ink">Deletion.</strong> Delete individual systems, clear the workspace, or delete your account at any time.</li>
          </ul>
        </Panel>
      </div>
    </>
  );
}
