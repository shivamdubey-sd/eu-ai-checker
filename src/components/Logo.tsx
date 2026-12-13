// Proviso mark: a "P" whose bowl closes on a short rule below it, the condition attached to a
// clause (a proviso). Drawn on a 32px grid; scales cleanly to favicon size.
export function LogoMark({ size = 28, inverse = false }: { size?: number; inverse?: boolean }) {
  const bg = inverse ? '#ffffff' : 'var(--color-brand, #0f5463)';
  const fg = inverse ? 'var(--color-brand, #0f5463)' : '#ffffff';
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden focusable="false">
      <rect width="32" height="32" rx="8" fill={bg} />
      <path d="M10 24V8h6.2a5 5 0 0 1 0 10H10" fill="none" stroke={fg} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M16.5 24h6" stroke={fg} strokeWidth="3.2" strokeLinecap="round" opacity="0.6" />
    </svg>
  );
}

export function Logo({ inverse = false, size = 28 }: { inverse?: boolean; size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark size={size} />
      <span className={`font-display font-bold text-[19px] tracking-[-0.02em] ${inverse ? 'text-white' : 'text-ink'}`}>Proviso</span>
    </span>
  );
}
