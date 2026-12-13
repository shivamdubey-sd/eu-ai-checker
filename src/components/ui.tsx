import clsx from 'clsx';
import { Info, Loader2 } from 'lucide-react';
import { useId, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Determination, ProvisionRef, RiskCategory } from '@shared/engine/types';
import { provisionUrl } from '@shared/regulatory/sources';
import { CATEGORY, DETERMINATION } from '@/lib/format';
import { GLOSSARY } from '@/lib/glossary';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
export function Button({ variant = 'secondary', size = 'md', loading, icon, children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md'; loading?: boolean; icon?: ReactNode }) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={clsx(
        'inline-flex items-center justify-center gap-2 font-semibold rounded-[var(--radius-control)] transition-colors disabled:opacity-55 disabled:cursor-not-allowed whitespace-nowrap',
        size === 'sm' ? 'h-8 px-3 text-[13px]' : 'h-10 px-4 text-[14.5px]',
        variant === 'primary' && 'bg-brand text-white hover:bg-brand-strong',
        variant === 'secondary' && 'bg-surface text-ink border border-line-strong hover:border-ink-2',
        variant === 'ghost' && 'text-ink-2 hover:bg-neutral-tint',
        variant === 'danger' && 'bg-surface text-prohibited border border-[color:var(--color-prohibited)]/40 hover:bg-prohibited-tint',
        className,
      )}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
}

export function ButtonLink({ to, variant = 'secondary', children, className, icon }: { to: string; variant?: Variant; children: ReactNode; className?: string; icon?: ReactNode }) {
  return (
    <Link
      to={to}
      className={clsx(
        'inline-flex items-center justify-center gap-2 h-10 px-4 text-[14.5px] font-semibold rounded-[var(--radius-control)] transition-colors',
        variant === 'primary' && 'bg-brand text-white hover:bg-brand-strong',
        variant === 'secondary' && 'bg-surface text-ink border border-line-strong hover:border-ink-2',
        variant === 'ghost' && 'text-ink-2 hover:bg-neutral-tint',
        className,
      )}
    >
      {icon}
      {children}
    </Link>
  );
}

export function Panel({ children, className, title, action, dashed, id }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode; dashed?: boolean; id?: string }) {
  return (
    <section id={id} className={clsx('panel', dashed && 'provisional', className)}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 px-5 pt-4 pb-3 border-b border-line">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          {action}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function RiskBadge({ category, size = 'md', provisional }: { category: RiskCategory; size?: 'sm' | 'md' | 'lg'; provisional?: boolean }) {
  const c = CATEGORY[category];
  return (
    <span
      className={clsx('inline-flex items-center gap-1.5 font-semibold rounded-full border', size === 'sm' && 'text-[12px] px-2 py-0.5', size === 'md' && 'text-[13px] px-2.5 py-1', size === 'lg' && 'text-[15px] px-3.5 py-1.5', provisional && 'border-dashed')}
      style={{ color: c.fg, background: c.bg, borderColor: `color-mix(in srgb, ${c.fg} 35%, transparent)` }}
    >
      <span className="size-1.5 rounded-full" style={{ background: c.fg }} aria-hidden />
      {size === 'sm' ? c.short : c.label}
    </span>
  );
}

export function DeterminationTag({ d }: { d: Determination }) {
  return (
    <span className={clsx('inline-flex items-center gap-1 text-[12.5px] font-medium px-2 py-0.5 rounded border', d === 'determined' ? 'text-minimal border-minimal/30 bg-minimal-tint' : 'text-ink-2 border-dashed border-line-strong bg-neutral-tint')} title={DETERMINATION[d].hint}>
      {DETERMINATION[d].label}
    </span>
  );
}

/** Violet chip = legal basis. Links to the Regulation Explorer, with EUR-Lex as fallback. */
export function ProvisionChip({ p, external }: { p: ProvisionRef; external?: boolean }) {
  const anchor = p.id.split('.')[0];
  const cls = 'inline-flex items-center text-[12px] font-semibold px-1.5 py-[1px] rounded bg-cite-tint text-cite hover:underline whitespace-nowrap';
  return external ? (
    <a href={provisionUrl(p.id)} target="_blank" rel="noreferrer" className={cls} title="Open on EUR-Lex">
      {p.label}
    </a>
  ) : (
    <Link to={`/app/regulation/${anchor}`} className={cls} title="Read in the Regulation Explorer">
      {p.label}
    </Link>
  );
}

export function Term({ k, children }: { k: keyof typeof GLOSSARY; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const g = GLOSSARY[k];
  return (
    <span className="relative inline-flex items-baseline">
      <button type="button" className="underline decoration-dotted decoration-ink-2/50 underline-offset-[3px] cursor-help text-inherit" aria-describedby={id} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}>
        {children ?? g.term}
      </button>
      <span role="tooltip" id={id} className={clsx('absolute z-50 left-0 top-full mt-1.5 w-72 p-3 text-[13px] leading-snug font-normal text-left text-white bg-ink rounded-lg shadow-lg', open ? 'block' : 'hidden')}>
        <span className="font-semibold block mb-0.5">{g.term}</span>
        {g.def}
      </span>
    </span>
  );
}

export function InfoNote({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'warn' | 'brand' }) {
  return (
    <div className={clsx('flex gap-2.5 text-[13.5px] leading-snug p-3 rounded-[var(--radius-control)] border', tone === 'neutral' && 'bg-neutral-tint border-line text-ink-2', tone === 'warn' && 'bg-high-tint border-high/25 text-ink', tone === 'brand' && 'bg-brand-tint border-brand/20 text-brand-ink')}>
      <Info className="size-4 mt-0.5 shrink-0" aria-hidden />
      <div>{children}</div>
    </div>
  );
}

export function Empty({ title, body, action, icon }: { title: string; body: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center px-6 py-12">
      {icon && <div className="mb-3 text-ink-2">{icon}</div>}
      <h3 className="text-[16px] font-semibold mb-1">{title}</h3>
      <p className="text-ink-2 text-[14px] max-w-md mb-4">{body}</p>
      {action}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[13px] font-semibold text-ink mb-1">{label}</span>
      {children}
      {hint && <span className="block text-[12.5px] text-muted mt-1">{hint}</span>}
    </label>
  );
}

export const inputCls = 'w-full h-10 px-3 rounded-[var(--radius-control)] border border-line-strong bg-surface text-[14.5px] text-ink placeholder:text-muted focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/15';

export function Select<T extends string>({ value, onChange, options, className, ariaLabel }: { value: T; onChange: (v: T) => void; options: { value: string; label: string }[]; className?: string; ariaLabel?: string }) {
  return (
    <select aria-label={ariaLabel} value={value} onChange={(e) => onChange(e.target.value as T)} className={clsx(inputCls, 'pr-8 cursor-pointer', className)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div role="tablist" className="flex gap-1 border-b border-line overflow-x-auto">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)} className={clsx('px-3.5 h-10 text-[14px] font-semibold border-b-2 -mb-px whitespace-nowrap', value === t.id ? 'border-brand text-brand-ink' : 'border-transparent text-ink-2 hover:text-ink')}>
          {t.label}
          {t.count !== undefined && <span className="ml-1.5 text-[12px] tabular text-muted">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Meter({ value, label }: { value: number | null; label?: string }) {
  const v = value ?? 0;
  const color = v >= 75 ? 'var(--color-minimal)' : v >= 40 ? 'var(--color-transparency)' : 'var(--color-high)';
  return (
    <div className="flex items-center gap-2.5" aria-label={label ?? 'Readiness'}>
      <div className="h-1.5 flex-1 rounded-full bg-neutral-tint overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${v}%`, background: color }} />
      </div>
      <span className="tabular text-[13px] font-semibold w-10 text-right">{value === null ? 'n/a' : `${v}%`}</span>
    </div>
  );
}

export function PageHeader({ title, description, actions, eyebrowLink }: { title: string; description?: ReactNode; actions?: ReactNode; eyebrowLink?: ReactNode }) {
  return (
    <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
      <div className="min-w-0">
        {eyebrowLink}
        <h1 className="text-[26px] md:text-[28px] font-bold leading-tight">{title}</h1>
        {description && <p className="text-ink-2 mt-1.5 max-w-2xl text-[15px]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 shrink-0">{actions}</div>}
    </div>
  );
}
