import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAllowance } from '@/components/Allowance';
import { AppShell } from '@/components/Shell';
import { Button, Field, PageHeader, Panel, inputCls } from '@/components/ui';
import { ApiError, api } from '@/lib/api';

// Unlinked administrator sign-in. The passphrase is checked on the server, which then sets a signed
// cookie; every admin-only response is enforced by the API, not by this page.
export default function Admin() {
  const allowance = useAllowance();
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [hours, setHours] = useState('24');
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api.adminLogin(pass);
      setPass('');
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <AppShell>
      <PageHeader title="Administrator" description="For the owner of this deployment." />
      <Panel title="Access" className="max-w-xl">
        {allowance?.admin ? (
          <div className="flex flex-col gap-3">
            <p className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-brand"><ShieldCheck className="size-4" /> Signed in as administrator on this browser for 30 days.</p>
            <p className="text-[14px] text-ink-2">Visitor limits do not apply; AI calls use the separate administrator budget. Model names, latency and cost are shown in activity timelines.</p>
            <div className="flex flex-wrap gap-2">
              <Link to="/about" className="h-9 px-4 inline-flex items-center rounded-[var(--radius-control)] bg-brand text-white font-semibold text-[14px]">Behind the product</Link>
              <Button variant="ghost" loading={busy} onClick={async () => { setBusy(true); await api.adminLogout().finally(() => setBusy(false)); }}>Sign out</Button>
            </div>
          </div>
        ) : allowance && !allowance.adminAvailable ? (
          <p className="text-[14px] text-ink-2">Administrator access is not configured on this deployment.</p>
        ) : (
          <form className="flex flex-wrap items-end gap-2" onSubmit={submit}>
            <Field label="Passphrase">
              <input type="password" autoComplete="current-password" className={`${inputCls} w-72`} value={pass} onChange={(e) => setPass(e.target.value)} />
            </Field>
            <Button type="submit" loading={busy} disabled={pass.length < 8}>Sign in</Button>
            {err && <p className="w-full text-[13px] text-prohibited">{err}</p>}
          </form>
        )}
      </Panel>
      {allowance?.admin && (
        <Panel title="Public live AI" className="max-w-xl mt-5">
          <p className="text-[14px] text-ink-2">
            Off by default, so the public demo costs nothing to run: visitors see sample data, the rule engine and pre-generated AI demonstrations. When on, each visitor gets 1 live assessment, 3 Copilot questions and 1 AI change explanation per 24 hours, under the global daily cap. It switches itself off at the end of the period.
          </p>
          <p className="text-[14px] font-semibold mt-3" role="status">
            {allowance.publicAi.enabled ? `On until ${new Date(allowance.publicAi.until!).toLocaleString()}` : 'Off'}
          </p>
          <div className="flex flex-wrap items-end gap-2 mt-3">
            {allowance.publicAi.enabled ? (
              <Button loading={busy} onClick={async () => { setBusy(true); await api.setPublicAi(false, 1).finally(() => setBusy(false)); }}>Turn off now</Button>
            ) : (
              <>
                <Field label="For">
                  <select className={`${inputCls} w-40`} value={hours} onChange={(e) => setHours(e.target.value)}>
                    <option value="1">1 hour</option>
                    <option value="24">24 hours</option>
                    <option value="72">3 days</option>
                    <option value="168">7 days</option>
                  </select>
                </Field>
                <Button variant="primary" loading={busy} onClick={async () => { setBusy(true); await api.setPublicAi(true, Number(hours)).finally(() => setBusy(false)); }}>Turn on</Button>
              </>
            )}
          </div>
        </Panel>
      )}
    </AppShell>
  );
}
