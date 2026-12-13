import { PageHeader, Panel } from '@/components/ui';
import { RiskMatrix, RisksTable } from '@/components/RisksTable';
import { useStore } from '@/lib/store';

export default function Risks() {
  const { systems, save } = useStore();
  const rows = systems.flatMap((s) => s.risks.map((r) => ({ r, s })));
  return (
    <>
      <PageHeader title="Risk register" description="Regulatory and operational risks identified by the rules, the AI analysis and your team, with ownership and mitigation status." />
      <div className="grid xl:grid-cols-[1fr_320px] gap-5 items-start">
        <RisksTable showSystem rows={rows} onChange={(r, s) => save({ ...s, risks: s.risks.map((x) => (x.id === r.id ? r : x)) }, { type: 'risk_updated', summary: `Risk "${r.title}" updated` })} />
        <Panel title="Open risks by likelihood and impact"><RiskMatrix risks={rows.map((x) => x.r)} /></Panel>
      </div>
    </>
  );
}
