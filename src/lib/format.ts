import type { Determination, RiskCategory } from '@shared/engine/types';

export const CATEGORY: Record<RiskCategory, { label: string; short: string; fg: string; bg: string; order: number; description: string }> = {
  prohibited: { label: 'Prohibited practice', short: 'Prohibited', fg: 'var(--color-prohibited)', bg: 'var(--color-prohibited-tint)', order: 0, description: 'Falls under an Article 5 prohibition. Cannot be placed on the EU market or used as described.' },
  high_risk: { label: 'High-risk', short: 'High-risk', fg: 'var(--color-high)', bg: 'var(--color-high-tint)', order: 1, description: 'Article 6 applies. Extensive provider or deployer obligations follow.' },
  transparency: { label: 'Transparency duties', short: 'Transparency', fg: 'var(--color-transparency)', bg: 'var(--color-transparency-tint)', order: 2, description: 'Not high-risk, but Article 50 requires disclosure or marking.' },
  minimal: { label: 'Minimal risk', short: 'Minimal', fg: 'var(--color-minimal)', bg: 'var(--color-minimal-tint)', order: 3, description: 'No high-risk or transparency trigger identified. Voluntary codes and AI literacy still apply.' },
  out_of_scope: { label: 'Outside the AI Act', short: 'Out of scope', fg: 'var(--color-neutral)', bg: 'var(--color-neutral-tint)', order: 4, description: 'Likely outside the Act’s scope on the information given.' },
  insufficient_information: { label: 'Needs more information', short: 'Undetermined', fg: 'var(--color-neutral)', bg: 'var(--color-neutral-tint)', order: 5, description: 'A decisive fact is missing. No category is forced.' },
};

export const DETERMINATION: Record<Determination, { label: string; hint: string }> = {
  determined: { label: 'Determined', hint: 'All decisive facts are known.' },
  provisional: { label: 'Provisional', hint: 'Open questions could change the result.' },
  insufficient: { label: 'Insufficient information', hint: 'A blocking question must be answered first.' },
};

export function fmtDate(iso: string | undefined, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!iso) return '';
  return new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso).toLocaleDateString('en-GB', { timeZone: 'UTC', ...opts });
}

export function daysUntil(iso: string, from = new Date()) {
  const a = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
  const b = Date.parse(`${iso}T00:00:00Z`);
  return Math.round((b - a) / 86400000);
}

export function relDays(iso: string) {
  const d = daysUntil(iso);
  if (d === 0) return 'today';
  if (d > 0) return d > 60 ? `in ${Math.round(d / 30.4)} months` : `in ${d} days`;
  return -d > 60 ? `${Math.round(-d / 30.4)} months ago` : `${-d} days ago`;
}

export function uid(prefix = '') {
  const a = crypto.getRandomValues(new Uint8Array(10));
  return prefix + Array.from(a, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 14);
}

export function usd(n: number) {
  return n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(3)}`;
}

export const ROLE_OPTIONS = [
  { value: 'provider', label: 'Provider' },
  { value: 'deployer', label: 'Deployer' },
  { value: 'provider_and_deployer', label: 'Provider and deployer' },
  { value: 'importer', label: 'Importer' },
  { value: 'distributor', label: 'Distributor' },
  { value: 'unknown', label: 'Not confirmed' },
];
