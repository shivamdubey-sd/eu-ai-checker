import { lazy, Suspense, useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from '@/components/Shell';
import { HumanCheck } from '@/components/HumanCheck';
import { Tour } from '@/components/Tour';
import Landing from '@/pages/Landing';

const About = lazy(() => import('@/pages/About'));
const Dashboard = lazy(() => import('@/pages/Dashboard'));
const Assess = lazy(() => import('@/pages/Assess'));
const Systems = lazy(() => import('@/pages/Systems'));
const SystemDetail = lazy(() => import('@/pages/SystemDetail'));
const Actions = lazy(() => import('@/pages/Actions'));
const Risks = lazy(() => import('@/pages/Risks'));
const Simulator = lazy(() => import('@/pages/Simulator'));
const Copilot = lazy(() => import('@/pages/Copilot'));
const Regulation = lazy(() => import('@/pages/Regulation'));
const Updates = lazy(() => import('@/pages/Updates'));
const Audit = lazy(() => import('@/pages/Audit'));
const Settings = lazy(() => import('@/pages/Settings'));
const NotFound = lazy(() => import('@/pages/NotFound'));
const Admin = lazy(() => import('@/pages/Admin'));

const TITLES: [RegExp, string][] = [
  [/^\/$/, 'Proviso – AI Compliance Checker | AI-Powered Regulatory Intelligence'],
  [/^\/about/, 'Behind the product | Proviso – AI Compliance Checker'],
  [/^\/admin/, 'Administrator | Proviso – AI Compliance Checker'],
  [/^\/app\/assess/, 'New assessment | Proviso – AI Compliance Checker'],
  [/^\/app\/systems/, 'AI systems | Proviso – AI Compliance Checker'],
  [/^\/app\/simulator/, 'What-if simulator | Proviso – AI Compliance Checker'],
  [/^\/app\/copilot/, 'Copilot | Proviso – AI Compliance Checker'],
  [/^\/app\/regulation/, 'Regulation explorer | Proviso – AI Compliance Checker'],
  [/^\/app\/actions/, 'Action centre | Proviso – AI Compliance Checker'],
  [/^\/app\/risks/, 'Risk register | Proviso – AI Compliance Checker'],
  [/^\/app\/updates/, 'Regulatory updates | Proviso – AI Compliance Checker'],
  [/^\/app\/audit/, 'Audit trail | Proviso – AI Compliance Checker'],
  [/^\/app\/settings/, 'Account and data | Proviso – AI Compliance Checker'],
  [/^\/app/, 'Overview | Proviso – AI Compliance Checker'],
];

function Loading() {
  return <div className="p-10 text-ink-2 text-[14px]" role="status">Loading…</div>;
}

export function App() {
  const { pathname } = useLocation();
  useEffect(() => {
    document.title = TITLES.find(([re]) => re.test(pathname))?.[1] ?? 'Proviso';
    window.scrollTo(0, 0);
  }, [pathname]);
  const inApp = pathname.startsWith('/app');
  const routes = (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/about" element={<About />} />
      <Route path="/app" element={<Dashboard />} />
      <Route path="/app/assess" element={<Assess />} />
      <Route path="/app/systems" element={<Systems />} />
      <Route path="/app/systems/:id" element={<SystemDetail />} />
      <Route path="/app/actions" element={<Actions />} />
      <Route path="/app/risks" element={<Risks />} />
      <Route path="/app/simulator" element={<Simulator />} />
      <Route path="/app/copilot" element={<Copilot />} />
      <Route path="/app/regulation" element={<Regulation />} />
      <Route path="/app/regulation/:id" element={<Regulation />} />
      <Route path="/app/updates" element={<Updates />} />
      <Route path="/app/audit" element={<Audit />} />
      <Route path="/app/settings" element={<Settings />} />
      <Route path="/admin" element={<Admin />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
  return (
    <>
      <HumanCheck />
      <Suspense fallback={<Loading />}>{inApp ? <AppShell>{routes}</AppShell> : routes}</Suspense>
      {inApp && <Tour />}
    </>
  );
}
