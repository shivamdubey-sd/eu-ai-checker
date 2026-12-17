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
    </AppShell>
  );
}
