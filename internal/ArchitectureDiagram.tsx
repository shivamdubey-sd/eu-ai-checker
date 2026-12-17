import React from 'react';
// System architecture, drawn as accessible SVG.
export function ArchitectureDiagram() {
  const box = (x: number, y: number, w: number, h: number, title: string, lines: string[], tone: 'brand' | 'plain' | 'cite' = 'plain') => (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={8} fill={tone === 'brand' ? '#e5eff1' : tone === 'cite' ? '#efebfc' : '#ffffff'} stroke={tone === 'brand' ? '#0f5463' : tone === 'cite' ? '#5a3fc8' : '#cdd4dc'} />
      <text x={x + 12} y={y + 22} fontSize="13.5" fontWeight="700" fill="#14202b">{title}</text>
      {lines.map((l, i) => (
        <text key={i} x={x + 12} y={y + 42 + i * 17} fontSize="12" fill="#3e4d5b">{l}</text>
      ))}
    </g>
  );
  const arrow = (x1: number, y1: number, x2: number, y2: number, label?: string) => (
    <g>
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#5f6e7c" strokeWidth="1.4" markerEnd="url(#arr)" />
      {label && <text x={(x1 + x2) / 2 + 6} y={(y1 + y2) / 2 - 4} fontSize="11" fill="#5f6e7c">{label}</text>}
    </g>
  );
  return (
    <figure className="panel p-3 overflow-x-auto">
      <svg viewBox="0 0 860 430" className="w-full min-w-[640px]" role="img" aria-labelledby="arch-title arch-desc">
        <title id="arch-title">Proviso architecture</title>
        <desc id="arch-desc">Browser app on Vercel calls a Cloudflare Worker API, which orchestrates Claude models, a shared rule engine, hybrid retrieval over D1 and Vectorize, and stores user workspaces in D1. GitHub Actions ingest EUR-Lex and deploy.</desc>
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#5f6e7c" /></marker>
        </defs>
        {box(20, 20, 250, 140, 'Browser app (Vercel)', ['React, TypeScript, Tailwind', 'Shared rule engine (runs locally)', 'What-if simulator, PDF reports', 'Local workspace + audit chain'], 'brand')}
        {box(330, 20, 250, 140, 'API (Cloudflare Worker)', ['Assessment orchestrator', 'Guardrails and validators', 'Copilot, regulation search', 'Passkeys, workspace sync'], 'brand')}
        {box(640, 20, 200, 110, 'Claude models', ['Haiku: fact extraction,', 'question wording', 'Sonnet: analysis, copilot'], 'cite')}
        {box(330, 220, 250, 120, 'Knowledge and data', ['D1: provisions + FTS5 index,', 'accounts, systems, audit trail', 'Vectorize: embeddings', 'KV: response cache'])}
        {box(640, 200, 200, 90, 'Workers AI', ['bge-small embeddings', 'for queries'])}
        {box(20, 220, 250, 120, 'Abuse and cost controls', ['Turnstile human check', 'Per-IP and global daily caps', 'Origin checks, size limits'])}
        {box(640, 320, 200, 90, 'EUR-Lex', ['Consolidated AI Act', 'Daily version monitor'])}
        {box(330, 370, 250, 50, 'GitHub Actions', ['Test, evaluate, ingest, deploy'])}
        {arrow(270, 90, 328, 90, '/api')}
        {arrow(580, 70, 638, 70)}
        {arrow(455, 160, 455, 218)}
        {arrow(580, 260, 638, 248)}
        {arrow(270, 280, 328, 280)}
        {arrow(638, 365, 582, 330, 'ingest')}
        {arrow(455, 368, 455, 342)}
      </svg>
    </figure>
  );
}
