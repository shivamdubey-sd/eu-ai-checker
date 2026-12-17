// Pre-generated AI demonstrations (real production responses recorded once by scripts/generate-demos.ts).
// Shown to visitors while live AI is off, always labelled as demonstrations.
import raw from '@/data/demo-ai.json';
import type { AnalyzeResponse, CopilotResponse, ExtractResponse, SimulateResponse } from '@/lib/api';

interface DemoData {
  generatedAt: string | null;
  models: string[];
  extractions: Record<string, ExtractResponse>;
  analyses: Record<string, AnalyzeResponse>;
  copilot: (CopilotResponse & { question: string })[];
  simulations: Record<string, SimulateResponse>;
}

export const DEMO = raw as unknown as DemoData;
export const demoReady = Boolean(DEMO.generatedAt);

export function demoLabel() {
  const d = DEMO.generatedAt ? new Date(DEMO.generatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  return `Pre-generated demonstration${d ? `, recorded ${d}` : ''}${DEMO.models.length ? ` with ${DEMO.models.join(' and ')}` : ''}. Live AI is off on this public demo.`;
}
