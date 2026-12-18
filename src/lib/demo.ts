// Pre-generated AI demonstrations (real production responses recorded once by scripts/generate-demos.ts).
// Shown to visitors while live AI is off, always labelled as demonstrations. The data (~400 kB) is a
// separate chunk loaded after first render, so it does not slow the initial page.
import { useEffect, useState } from 'react';
import type { AnalyzeResponse, CopilotResponse, ExtractResponse, SimulateResponse } from '@/lib/api';

export interface DemoData {
  generatedAt: string | null;
  models: string[];
  extractions: Record<string, ExtractResponse>;
  analyses: Record<string, AnalyzeResponse>;
  copilot: (CopilotResponse & { question: string })[];
  simulations: Record<string, SimulateResponse>;
}

const EMPTY: DemoData = { generatedAt: null, models: [], extractions: {}, analyses: {}, copilot: [], simulations: {} };
let data: DemoData = EMPTY;
let pending: Promise<DemoData> | null = null;

export function loadDemo(): Promise<DemoData> {
  pending ??= import('@/data/demo-ai.json')
    .then((m) => (data = m.default as unknown as DemoData))
    .catch(() => EMPTY);
  return pending;
}

export function getDemo(): DemoData {
  return data;
}

export function useDemo(): DemoData {
  const [d, setD] = useState(data);
  useEffect(() => {
    let alive = true;
    loadDemo().then((x) => alive && setD(x));
    return () => {
      alive = false;
    };
  }, []);
  return d;
}

export function demoLabel() {
  const d = data.generatedAt ? new Date(data.generatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  return `Pre-generated demonstration${d ? `, recorded ${d}` : ''}${data.models.length ? ` with ${data.models.join(' and ')}` : ''}. Live AI is off on this public demo.`;
}
