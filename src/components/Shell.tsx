import { useAllowance } from '@/components/Allowance';
import clsx from 'clsx';
import { BookOpen, Bell, Boxes, Cloud, CloudOff, FlaskConical, History, Info, LayoutDashboard, ListChecks, Menu, MessageSquareText, Plus, Settings, ShieldAlert, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useStore } from '@/lib/store';
import { Logo } from './Logo';

const NAV: { group: string; items: { to: string; label: string; icon: typeof LayoutDashboard; tour?: string }[] }[] = [
  {
    group: 'Workspace',
    items: [
      { to: '/app', label: 'Overview', icon: LayoutDashboard },
      { to: '/app/assess', label: 'New assessment', icon: Plus, tour: 'nav-assess' },
      { to: '/app/systems', label: 'AI systems', icon: Boxes },
      { to: '/app/actions', label: 'Action centre', icon: ListChecks },
      { to: '/app/risks', label: 'Risk register', icon: ShieldAlert },
    ],
  },
  {
    group: 'Intelligence',
    items: [
      { to: '/app/simulator', label: 'What-if simulator', icon: FlaskConical, tour: 'nav-sim' },
      { to: '/app/copilot', label: 'Copilot', icon: MessageSquareText, tour: 'nav-copilot' },
      { to: '/app/regulation', label: 'Regulation explorer', icon: BookOpen },
      { to: '/app/updates', label: 'Regulatory updates', icon: Bell },
    ],
  },
  {
    group: 'Governance',
    items: [
      { to: '/app/audit', label: 'Audit trail', icon: History },
      { to: '/app/settings', label: 'Account and data', icon: Settings },
    ],
  },
];

function SideNav({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Main" className="flex flex-col gap-6">
      {NAV.map((g) => (
        <div key={g.group}>
          <div className="px-3 mb-1.5 text-[12px] font-semibold text-muted">{g.group}</div>
          <ul className="flex flex-col gap-0.5">
            {g.items.map((it) => (
              <li key={it.to}>
                <NavLink
                  to={it.to}
                  end={it.to === '/app'}
                  onClick={onNavigate}
                  data-tour={it.tour}
                  className={({ isActive }) => clsx('flex items-center gap-2.5 h-9 px-3 rounded-[var(--radius-control)] text-[14.5px] font-medium', isActive ? 'bg-brand-tint text-brand-ink font-semibold' : 'text-ink-2 hover:bg-neutral-tint hover:text-ink')}
                >
                  <it.icon className="size-[17px]" aria-hidden />
                  {it.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function SyncStatus() {
  const { user, sync, systems } = useStore();
  const sample = systems.some((s) => s.isSample);
  return (
    <div className="flex items-center gap-3 text-[13px]">
      {sample && <span className="hidden sm:inline-flex px-2 py-0.5 rounded border border-dashed border-line-strong text-ink-2">Sample workspace</span>}
      {user ? (
        <Link to="/app/settings" className="inline-flex items-center gap-1.5 text-ink-2 hover:text-ink">
          <Cloud className="size-4" aria-hidden />
          <span className="hidden sm:inline">{sync === 'syncing' ? 'Saving…' : sync === 'error' ? 'Sync issue' : `Synced to ${user.displayName}`}</span>
        </Link>
      ) : (
        <Link to="/app/settings" className="inline-flex items-center gap-1.5 text-ink-2 hover:text-ink" title="Data is stored only in this browser. Sign in with a passkey to sync.">
          <CloudOff className="size-4" aria-hidden />
          <span className="hidden sm:inline">Stored in this browser</span>
        </Link>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const isAdmin = Boolean(useAllowance()?.admin);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[248px_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 bg-surface px-3 py-2 rounded z-50">Skip to content</a>
      <div className="hidden lg:block border-r border-line bg-surface">
      <aside className="flex flex-col gap-6 px-3 py-5 sticky top-0 h-screen overflow-y-auto scroll-quiet">
        <Link to="/" className="px-2" aria-label="Proviso – AI Compliance Checker, home">
          <Logo descriptor />
        </Link>
        <SideNav />
        <div className="mt-auto px-1">
          {isAdmin && (
            <Link to="/about" className="flex items-center gap-2 px-2 h-9 text-[14px] text-ink-2 hover:text-ink rounded hover:bg-neutral-tint">
              <Info className="size-4" aria-hidden /> Behind the product
            </Link>
          )}
          <p className="px-2 mt-2 text-[12px] leading-snug text-muted">Preliminary, AI-assisted assessments. Not legal advice.</p>
        </div>
      </aside>
      </div>

      {open && (
        <div className="lg:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-ink/40" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-0 bottom-0 w-[280px] bg-surface p-4 overflow-y-auto scroll-quiet flex flex-col gap-6">
            <div className="flex items-center justify-between">
              <Logo />
              <button onClick={() => setOpen(false)} aria-label="Close menu" className="p-2 rounded hover:bg-neutral-tint">
                <X className="size-5" />
              </button>
            </div>
            <SideNav onNavigate={() => setOpen(false)} />
            {isAdmin && <Link to="/about" className="text-[14px] text-ink-2 px-3">Behind the product</Link>}
          </div>
        </div>
      )}

      <div className="min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 flex items-center justify-between gap-3 px-4 md:px-8 bg-paper/90 backdrop-blur border-b border-line">
          <div className="flex items-center gap-2 lg:hidden">
            <button onClick={() => setOpen(true)} aria-label="Open menu" className="p-2 -ml-2 rounded hover:bg-neutral-tint">
              <Menu className="size-5" />
            </button>
            <Link to="/app" aria-label="Overview">
              <Logo size={24} />
            </Link>
          </div>
          <div className="hidden lg:block text-[13px] text-muted">Knowledge base: AI Act consolidated text of 27 Jul 2026, including the Digital Omnibus</div>
          <SyncStatus />
        </header>
        <main id="main" className="flex-1 px-4 md:px-8 py-6 md:py-8 max-w-[1320px] w-full">
          {children}
        </main>
      </div>
    </div>
  );
}
