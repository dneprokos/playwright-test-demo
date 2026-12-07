import type { Category, DistrictId } from '../data/types';

export interface DistrictMeta {
  id: DistrictId;
  name: string;
  short: string;
  position: [number, number, number];
  /** height of the label / tooltip anchor */
  top: number;
  /** camera offset when focusing this district */
  focus: [number, number, number];
  accent: string;
  description: string;
}

export const COLORS = {
  bg: '#0a0f24',
  ground: '#141b3d',
  plaza: '#1b2452',
  road: '#0f1530',
  building: '#d5def5',
  buildingAlt: '#aebde6',
  glass: '#7dd3fc',
  cyan: '#22d3ee',
  blue: '#3b82f6',
  purple: '#8b5cf6',
  violet: '#a78bfa',
  white: '#f8fafc',
  passed: '#22d3ee',
  failed: '#f43f5e',
  flaky: '#f59e0b',
  never: '#334155',
  running: '#ffffff',
  idle: '#1e3a8a',
};

export const DISTRICTS: Record<DistrictId, DistrictMeta> = {
  hq: {
    id: 'hq',
    name: 'Automation Headquarters',
    short: 'HQ',
    position: [0, 0, 0],
    top: 11,
    focus: [16, 14, 16],
    accent: COLORS.cyan,
    description: 'The Playwright framework core: page-object base, helpers, fixtures and configuration.',
  },
  ui: {
    id: 'ui',
    name: 'UI Automation',
    short: 'UI',
    position: [-15, 0, -14],
    top: 8,
    focus: [12, 12, 12],
    accent: COLORS.cyan,
    description: 'Browser-driven component and page tests. Each lit window is one real test.',
  },
  api: {
    id: 'api',
    name: 'API Automation',
    short: 'API',
    position: [-5, 0, -19],
    top: 6,
    focus: [10, 10, 12],
    accent: COLORS.blue,
    description: 'HTTP-level tests against REST services via request fixtures and API facades.',
  },
  integration: {
    id: 'integration',
    name: 'Integration Testing',
    short: 'INT',
    position: [5, 0, -19],
    top: 6,
    focus: [10, 10, 12],
    accent: COLORS.violet,
    description: 'Network interception, mocked responses and database-backed tests.',
  },
  e2e: {
    id: 'e2e',
    name: 'End-to-End Testing',
    short: 'E2E',
    position: [15, 0, -14],
    top: 7,
    focus: [12, 12, 12],
    accent: COLORS.purple,
    description: 'Full user journeys: authentication, multi-window flows, shop categories.',
  },
  cicd: {
    id: 'cicd',
    name: 'CI/CD Factory',
    short: 'CI/CD',
    position: [-22, 0, 3],
    top: 7,
    focus: [14, 14, 16],
    accent: COLORS.blue,
    description: 'GitHub Actions pipeline. Jobs ride the conveyor through each workflow step.',
  },
  exec: {
    id: 'exec',
    name: 'Execution Center',
    short: 'EXEC',
    position: [-8, 0, 15],
    top: 6,
    focus: [12, 13, 14],
    accent: COLORS.cyan,
    description: 'Playwright workers. Each rack is a parallel worker running real tests.',
  },
  reporting: {
    id: 'reporting',
    name: 'Reporting Tower',
    short: 'REPORT',
    position: [21, 0, 2],
    top: 18,
    focus: [14, 18, 16],
    accent: COLORS.violet,
    description: 'Allure-backed analytics: pass rate, flaky tests, stability and trends.',
  },
  ai: {
    id: 'ai',
    name: 'AI Agent Hub',
    short: 'AI',
    position: [21, 0, 17],
    top: 8,
    focus: [12, 12, 14],
    accent: COLORS.purple,
    description: 'Autonomous agents that investigate failures, heal tests and generate coverage.',
  },
  defects: {
    id: 'defects',
    name: 'Defect Investigation Center',
    short: 'DEFECTS',
    position: [7, 0, 16],
    top: 6,
    focus: [11, 11, 13],
    accent: COLORS.failed,
    description: 'Failures become defects here; agents diagnose root cause and drive fixes.',
  },
  infra: {
    id: 'infra',
    name: 'Infrastructure Zone',
    short: 'INFRA',
    position: [-25, 0, 18],
    top: 5,
    focus: [12, 12, 14],
    accent: COLORS.blue,
    description: 'Browsers, external services, databases and containers tests depend on.',
  },
};

export const DISTRICT_ORDER: DistrictId[] = ['hq', 'ui', 'api', 'integration', 'e2e', 'cicd', 'exec', 'reporting', 'ai', 'defects', 'infra'];
export const CATEGORIES: Category[] = ['ui', 'api', 'integration', 'e2e'];

/** Data conduits — each represents a real flow in the automation system. */
export interface Connection {
  id: string;
  from: DistrictId;
  to: DistrictId;
  label: string;
  color: string;
  lift: number;
}

export const CONNECTIONS: Connection[] = [
  { id: 'cicd-exec', from: 'cicd', to: 'exec', label: 'Jobs dispatched to workers', color: COLORS.blue, lift: 5 },
  { id: 'infra-exec', from: 'infra', to: 'exec', label: 'Environments provisioned', color: COLORS.blue, lift: 3 },
  ...(['ui', 'api', 'integration', 'e2e'] as Category[]).map((c) => ({
    id: `exec-${c}`,
    from: 'exec' as DistrictId,
    to: c as DistrictId,
    label: `Executing ${c.toUpperCase()} tests`,
    color: COLORS.cyan,
    lift: 7,
  })),
  ...(['ui', 'api', 'integration', 'e2e'] as Category[]).map((c) => ({
    id: `${c}-reporting`,
    from: c as DistrictId,
    to: 'reporting' as DistrictId,
    label: 'Results published',
    color: COLORS.violet,
    lift: 6,
  })),
  { id: 'exec-defects', from: 'exec', to: 'defects', label: 'Failures reported', color: COLORS.failed, lift: 3 },
  { id: 'defects-ai', from: 'defects', to: 'ai', label: 'Agents assigned', color: COLORS.purple, lift: 4 },
  { id: 'reporting-hq', from: 'reporting', to: 'hq', label: 'Quality signals', color: COLORS.violet, lift: 6 },
  { id: 'cicd-hq', from: 'cicd', to: 'hq', label: 'Pipeline status', color: COLORS.blue, lift: 5 },
  { id: 'ai-hq', from: 'ai', to: 'hq', label: 'Framework maintenance', color: COLORS.purple, lift: 6 },
];

export const ROADS: [DistrictId, DistrictId][] = [
  ['hq', 'cicd'],
  ['hq', 'exec'],
  ['hq', 'reporting'],
  ['hq', 'defects'],
  ['hq', 'ui'],
  ['hq', 'e2e'],
  ['hq', 'api'],
  ['hq', 'integration'],
  ['cicd', 'infra'],
  ['exec', 'infra'],
  ['exec', 'defects'],
  ['defects', 'ai'],
  ['reporting', 'ai'],
  ['ui', 'api'],
  ['integration', 'e2e'],
  ['api', 'integration'],
];

export function distance(a: DistrictId, b: DistrictId) {
  const pa = DISTRICTS[a].position;
  const pb = DISTRICTS[b].position;
  return Math.hypot(pa[0] - pb[0], pa[2] - pb[2]);
}
