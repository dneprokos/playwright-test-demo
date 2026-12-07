import raw from './inventory.json';
import type { Category, Env, HistoryPoint, Inventory, InventoryTest, SimTest } from './types';

export const inventory = raw as unknown as Inventory;

/** Deterministic 0..1 hash so the same test always gets the same baseline traits. */
export function hash01(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

const DEFAULT_DURATION: Record<Category, number> = { ui: 4200, e2e: 8500, api: 900, integration: 3600 };

// ---------------------------------------------------------------- environments
const projectLabel = (dir: string) => inventory.projects.find((p) => p.dir === dir)?.name ?? dir;

function buildEnvs(): Env[] {
  const envs: Env[] = [];
  const browsers = new Set<string>();
  for (const p of inventory.projects) {
    for (const n of p.configProjects) {
      if (/firefox/i.test(n)) browsers.add('Firefox');
      else if (/safari|webkit/i.test(n)) browsers.add('WebKit');
      else if (/local/i.test(n) && /chrome/i.test(n)) browsers.add('Google Chrome');
      else browsers.add('Chromium');
    }
  }
  if (!browsers.size) browsers.add('Chromium');
  for (const b of browsers) {
    envs.push({
      id: `browser:${b}`,
      name: b,
      kind: 'browser',
      available: true,
      latencyMs: 0,
      outageUntil: null,
      uses: 0,
      detail: `Playwright ${b} browser pool`,
    });
  }
  for (const s of inventory.services) {
    envs.push({
      id: `svc:${s.host}`,
      name: s.host,
      kind: 'service',
      available: true,
      latencyMs: 60 + Math.round(hash01(s.host) * 240),
      outageUntil: null,
      uses: 0,
      detail: `External service referenced ${s.refs}× in test code`,
    });
  }
  // Projects whose base URL lives in .env (not read) get a generic target service.
  for (const p of inventory.projects) {
    if (p.dir.includes('herokuapp') && envs.some((e) => e.id === 'svc:the-internet.herokuapp.com')) continue;
    envs.push({
      id: `svc:${p.dir}`,
      name: `${p.name.replace(/ Tests$/, '')} target`,
      kind: 'service',
      available: true,
      latencyMs: 80 + Math.round(hash01(p.dir) * 200),
      outageUntil: null,
      uses: 0,
      detail: `Application under test for ${p.name} (base URL from project .env)`,
    });
  }
  if (inventory.infra.sql)
    envs.push({
      id: 'db:mssql',
      name: 'MSSQL',
      kind: 'database',
      available: true,
      latencyMs: 25,
      outageUntil: null,
      uses: 0,
      detail: 'SQL Server used by services-sql request layer',
    });
  if (inventory.infra.docker)
    envs.push({
      id: 'ctr:herokuapp',
      name: 'Herokuapp container',
      kind: 'container',
      available: true,
      latencyMs: 5,
      outageUntil: null,
      uses: 0,
      detail: 'Dockerized test runner (Herokuapp-tests-dockerfile / docker-compose)',
    });
  return envs;
}

export const initialEnvs = buildEnvs();

function dependencyFor(t: Pick<InventoryTest, 'file' | 'project' | 'title'>): string {
  const s = `${t.file} ${t.title}`.toLowerCase();
  const find = (kw: string) => initialEnvs.find((e) => e.kind === 'service' && e.name.includes(kw))?.id;
  if (s.includes('petstore')) return find('petstore') ?? `svc:${t.project}`;
  if (s.includes('countr')) return find('restcountries') ?? `svc:${t.project}`;
  if (s.includes('ninja')) return find('ninjapizza') ?? `svc:${t.project}`;
  if (s.includes('karabas')) return find('karabas') ?? `svc:${t.project}`;
  if (s.includes('sql')) return 'db:mssql';
  if (t.project.includes('herokuapp')) return find('herokuapp') ?? `svc:${t.project}`;
  return `svc:${t.project}`;
}

// ---------------------------------------------------------------- tests
export function toSimTest(t: InventoryTest): SimTest {
  const r = t.results;
  const h = hash01(t.id);
  const lastStatus = r?.lastStatus === 'broken' ? 'broken' : r?.lastStatus ?? 'never';
  return {
    id: t.id,
    title: t.title,
    describe: t.describe,
    file: t.file,
    line: t.line,
    project: t.project,
    category: t.category,
    tags: t.tags,
    generated: false,
    dependency: dependencyFor(t),
    baseDurationMs: r?.avgDurationMs ?? Math.round(DEFAULT_DURATION[t.category] * (0.6 + h * 0.9)),
    // historical flip-rate drives live flakiness; unseen tests get a small baseline
    flakiness: Math.min(0.35, (r?.flakiness ?? 0) * 0.3 + 0.01 + h * 0.03),
    regression: t.modifier === 'fail' ? 'Expected failure (test.fail)' : null,
    historicalRuns: r?.runs ?? 0,
    runs: 0,
    passed: 0,
    failed: 0,
    flakyRuns: 0,
    lastStatus: lastStatus === 'failed' ? 'failed' : lastStatus,
    lastDurationMs: r?.avgDurationMs ?? null,
    lastMessage: r?.lastMessage ?? null,
    recent: (r?.recent ?? []).map((s) => (s === 'broken' ? 'broken' : s)),
    running: false,
  };
}

export const initialTests = inventory.tests.filter((t) => t.modifier !== 'skip' && t.modifier !== 'fixme').map(toSimTest);
export const skippedTests = inventory.tests.filter((t) => t.modifier === 'skip' || t.modifier === 'fixme');

export const initialHistory: HistoryPoint[] = inventory.results.byDay.map((d) => ({
  label: d.day,
  source: 'allure',
  passRate: d.total ? d.passed / Math.max(1, d.passed + d.failed) : 0,
  passed: d.passed,
  failed: d.failed,
  flaky: 0,
  total: d.total,
  durationSec: d.durationMs / 1000,
}));

// ---------------------------------------------------------------- pipeline
const workflow = inventory.workflows[0];

export function shortStage(step: string): string {
  const s = step.toLowerCase();
  if (s.includes('checkout')) return 'Checkout';
  if (s.includes('node')) return 'Setup Node';
  if (s.includes('playwright') && s.includes('install')) return 'Browsers';
  if (s.includes('dependenc') && s.includes('playwright')) return 'Browsers';
  if (s.includes('install')) return 'Install';
  if (s.includes('build')) return 'Build';
  if (s.includes('run') && s.includes('test')) return 'Run Tests';
  if (s.includes('upload')) return 'Upload';
  if (s.includes('publish')) return 'Publish';
  return step.length > 12 ? step.slice(0, 11) + '…' : step;
}

export const pipelineSteps: string[] = workflow?.steps?.length
  ? workflow.steps
  : ['Checkout', 'Install', 'Build', 'Run Playwright Tests', 'Publish Results'];
export const pipelineStages = pipelineSteps.map(shortStage);
export const testStageIndex = Math.max(
  0,
  pipelineStages.findIndex((s) => s === 'Run Tests'),
);
export const workflowMeta = workflow ?? { file: '(none)', name: 'Simulated pipeline', steps: pipelineSteps, branches: ['main'], triggers: ['push'], node: null };

export const BASE_STAGE_SECONDS: Record<string, number> = {
  Checkout: 1.2,
  'Setup Node': 1.4,
  Install: 2.6,
  Build: 2.2,
  Browsers: 2.4,
  Upload: 1.2,
  Publish: 1.4,
};

export { projectLabel };
