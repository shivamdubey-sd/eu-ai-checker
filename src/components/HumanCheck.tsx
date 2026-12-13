import { Turnstile, type TurnstileInstance } from '@marsidev/react-turnstile';
import { useEffect, useRef } from 'react';
import { registerTurnstile } from '@/lib/api';

// Invisible Cloudflare Turnstile. When VITE_TURNSTILE_SITE_KEY is not set (local dev),
// the API accepts a placeholder token and no widget is rendered.
const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;

export function HumanCheck() {
  const ref = useRef<TurnstileInstance | null>(null);
  const waiters = useRef<((t: string) => void)[]>([]);
  useEffect(() => {
    if (!SITE_KEY) return;
    registerTurnstile(
      () =>
        new Promise<string>((resolve) => {
          const existing = ref.current?.getResponse();
          if (existing) {
            ref.current?.reset();
            return resolve(existing);
          }
          waiters.current.push(resolve);
          ref.current?.execute();
        }),
    );
    return () => registerTurnstile(null);
  }, []);
  if (!SITE_KEY) return null;
  return (
    <div className="fixed bottom-3 right-3 z-50 no-print">
      <Turnstile
        ref={ref}
        siteKey={SITE_KEY}
        options={{ execution: 'execute', appearance: 'interaction-only', size: 'flexible' }}
        onSuccess={(t) => {
          const w = waiters.current.splice(0);
          w.forEach((fn) => fn(t));
          if (w.length) ref.current?.reset();
        }}
      />
    </div>
  );
}
