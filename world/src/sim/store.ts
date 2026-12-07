import { create } from 'zustand';
import {
  BASE_STAGE_SECONDS,
  initialEnvs,
  initialHistory,
  initialTests,
  inventory,
  pipelineStages,
  testStageIndex,
} from '../data/inventory';
import type {
  Agent,
  AgentRole,
  Category,
  Defect,
  DistrictId,
  Env,
  HistoryPoint,
  PipelineRun,
  Pulse,
  QueueItem,
  RunStatus,
  SelectedItem,
  SimEvent,
  SimTest,
  Worker,
} from '../data/types';
import { COLORS, distance } from '../world/layout';

// ---------------------------------------------------------------- tunables
const TIME_COMPRESSION = 0.42; // real ms of a test -> sim seconds factor (/1000)
const AUTO_TRIGGER_EVERY = 14; // seconds between scheduled pipeline triggers while idle
const MAX_GENERATED = 30;
const REGRESSION_CHANCE = 0.012; // per execution: app change breaks the test until healed
const OUTAGE_CHANCE_PER_SEC = 0.004;
const AGENT_SPEED = 9; // world units / sim second

const REGRESSION_MESSAGES = [
  "TimeoutError: locator.click: Timeout 30000ms exceeded waiting for getByRole('button')",
  'Error: expect(locator).toHaveText() — expected "Welcome" received "Welcome back"',
  'Error: strict mode violation: locator resolved to 2 elements',
  'Error: expect(received).toBe(expected) — Expected: 200 Received: 500',
  'Error: Screenshot comparison failed: 1423 pixels (ratio 0.02) are different',
  "TimeoutError: page.waitForSelector: Timeout 10000ms exceeded for '#content'",
];
const ROOT_CAUSES: Record<Defect['kind'], string[]> = {
  regression: [
    'Locator drift — DOM attribute renamed in latest deploy',
    'UI copy changed; assertion text outdated',
    'API contract changed: new required field',
    'Visual baseline outdated after style update',
    'Element now rendered twice (strict mode)',
  ],
  flaky: [
    'Race condition: assertion before network idle',
    'Animation not finished before screenshot',
    'Shared test data collision between parallel workers',
    'Third-party script slows first paint intermittently',
  ],
  environment: ['Dependent environment unavailable (outage)'],
};
const FIX_ACTIONS: Record<Defect['kind'], string[]> = {
  regression: ['Updating page-object locator', 'Re-baselining assertion', 'Refreshing visual snapshot', 'Updating API schema'],
  flaky: ['Adding web-first wait', 'Isolating test data per worker', 'Stabilizing with expect.poll'],
  environment: ['Waiting for environment'],
};

// ---------------------------------------------------------------- state
export interface SimState {
  time: number;
  speed: number;
  paused: boolean;
  effects: boolean;
  tests: SimTest[];
  envs: Env[];
  runs: PipelineRun[];
  nextRunId: number;
  queue: QueueItem[];
  workers: Worker[];
  defects: Defect[];
  nextDefectId: number;
  agents: Agent[];
  history: HistoryPoint[];
  events: SimEvent[];
  nextEventId: number;
  pulses: Pulse[];
  nextPulseId: number;
  coveredPages: string[];
  lastAutoTrigger: number;
  lastGenerate: number;
  lastAnalysis: number;
  executedTotal: number;
  executionStamps: number[]; // sim times of completed executions (for throughput)
  generatedCount: number;
  fixesApplied: number;
  diagnosed: number;
  autoPipeline: boolean;
  chaos: boolean;

  hovered: DistrictId | null;
  selected: DistrictId | null;
  selectedItem: SelectedItem | null;
  hoveredItem: SelectedItem | null;
  cameraResetToken: number;

  tick: (dt: number) => void;
  triggerPipeline: (trigger?: string) => void;
  runSingleTest: (testId: string) => void;
  toggleEnv: (envId: string) => void;
  injectOutage: () => void;
  setWorkers: (n: number) => void;
  requestGeneration: () => void;
  setSpeed: (s: number) => void;
  togglePause: () => void;
  toggleEffects: () => void;
  toggleAutoPipeline: () => void;
  toggleChaos: () => void;
  hover: (d: DistrictId | null) => void;
  hoverItem: (i: SelectedItem | null) => void;
  select: (d: DistrictId | null, item?: SelectedItem | null) => void;
  selectItem: (item: SelectedItem | null) => void;
  resetCamera: () => void;
}

const WORKER_COUNT = Math.max(4, ...inventory.projects.map((p) => p.workers ?? 0), 6);

function makeWorker(i: number): Worker {
  return {
    id: i,
    name: `worker-${String(i + 1).padStart(2, '0')}`,
    status: 'idle',
    testId: null,
    runId: null,
    env: null,
    elapsed: 0,
    duration: 0,
    outcome: null,
    message: null,
    executed: 0,
    failures: 0,
    flashUntil: 0,
    lastOutcome: null,
  };
}

const AGENT_DEFS: { id: string; name: string; role: AgentRole; color: string }[] = [
  { id: 'probe', name: 'Probe', role: 'investigator', color: '#f472b6' },
  { id: 'tracer', name: 'Tracer', role: 'investigator', color: '#fb7185' },
  { id: 'mender', name: 'Mender', role: 'maintainer', color: '#34d399' },
  { id: 'patch', name: 'Patch', role: 'maintainer', color: '#2dd4bf' },
  { id: 'forge', name: 'Forge', role: 'generator', color: '#a78bfa' },
  { id: 'oracle', name: 'Oracle', role: 'analyst', color: '#60a5fa' },
];

const makeAgent = (d: (typeof AGENT_DEFS)[number]): Agent => ({
  ...d,
  status: 'idle',
  location: 'ai',
  from: 'ai',
  to: 'ai',
  travel: 1,
  travelTime: 1,
  workElapsed: 0,
  workDuration: 0,
  task: null,
  ref: null,
  phase: null,
  completed: 0,
});

const rand = Math.random;
const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];

function emptyByCat(): Record<Category, { passed: number; failed: number }> {
  return { ui: { passed: 0, failed: 0 }, api: { passed: 0, failed: 0 }, integration: { passed: 0, failed: 0 }, e2e: { passed: 0, failed: 0 } };
}

function stageDurations(): number[] {
  return pipelineStages.map((s, i) => (i === testStageIndex ? 0 : (BASE_STAGE_SECONDS[s] ?? 1.5) * (0.75 + rand() * 0.5)));
}

// ---------------------------------------------------------------- store
export const useSim = create<SimState>()((set, get) => {
  // Mutable working copy used inside tick; committed with one set() per tick.
  type Draft = Pick<
    SimState,
    | 'time'
    | 'tests'
    | 'envs'
    | 'runs'
    | 'nextRunId'
    | 'queue'
    | 'workers'
    | 'defects'
    | 'nextDefectId'
    | 'agents'
    | 'history'
    | 'events'
    | 'nextEventId'
    | 'pulses'
    | 'nextPulseId'
    | 'coveredPages'
    | 'lastAutoTrigger'
    | 'lastGenerate'
    | 'lastAnalysis'
    | 'executedTotal'
    | 'executionStamps'
    | 'generatedCount'
    | 'fixesApplied'
    | 'diagnosed'
  >;

  const log = (d: Draft, district: DistrictId, level: SimEvent['level'], text: string) => {
    d.events = [{ id: d.nextEventId++, t: d.time, district, level, text }, ...d.events].slice(0, 120);
  };
  const pulse = (d: Draft, from: DistrictId, to: DistrictId, color: string, size = 1) => {
    d.pulses.push({ id: d.nextPulseId++, from, to, color, born: d.time, size });
  };

  const draft = (): Draft => {
    const s = get();
    return {
      time: s.time,
      tests: s.tests.map((t) => ({ ...t })),
      envs: s.envs.map((e) => ({ ...e })),
      runs: s.runs.map((r) => ({ ...r })),
      nextRunId: s.nextRunId,
      queue: [...s.queue],
      workers: s.workers.map((w) => ({ ...w })),
      defects: s.defects.map((x) => ({ ...x })),
      nextDefectId: s.nextDefectId,
      agents: s.agents.map((a) => ({ ...a })),
      history: s.history,
      events: s.events,
      nextEventId: s.nextEventId,
      pulses: [...s.pulses],
      nextPulseId: s.nextPulseId,
      coveredPages: s.coveredPages,
      lastAutoTrigger: s.lastAutoTrigger,
      lastGenerate: s.lastGenerate,
      lastAnalysis: s.lastAnalysis,
      executedTotal: s.executedTotal,
      executionStamps: s.executionStamps,
      generatedCount: s.generatedCount,
      fixesApplied: s.fixesApplied,
      diagnosed: s.diagnosed,
    };
  };

  const enqueueRun = (d: Draft, trigger: string) => {
    const id = d.nextRunId++;
    d.runs.push({
      id,
      status: 'queued',
      trigger,
      branch: inventory.repo.branch ?? 'main',
      stage: 0,
      stageElapsed: 0,
      stageDurations: stageDurations(),
      createdAt: d.time,
      startedAt: null,
      finishedAt: null,
      total: 0,
      executed: 0,
      passed: 0,
      failed: 0,
      flaky: 0,
      failedStage: null,
      byCategory: emptyByCat(),
    });
    if (d.runs.length > 40) d.runs = d.runs.slice(-40);
    log(d, 'cicd', 'info', `Pipeline #${id} queued (${trigger})`);
  };

  // ---------------- pipeline
  const stepPipeline = (d: Draft, dt: number) => {
    const running = d.runs.filter((r) => r.status === 'running');
    const queued = d.runs.filter((r) => r.status === 'queued');
    if (running.length < 2 && queued.length) {
      // only one run may be in/before the test stage at a time to keep the queue readable
      const blocking = running.some((r) => r.stage <= testStageIndex);
      if (!blocking) {
        const r = queued[0];
        r.status = 'running';
        r.startedAt = d.time;
        log(d, 'cicd', 'info', `Pipeline #${r.id} started on ${r.branch}`);
        pulse(d, 'cicd', 'hq', COLORS.blue);
      }
    }
    for (const r of d.runs) {
      if (r.status !== 'running') continue;
      if (r.stage === testStageIndex) {
        // test stage completes when every test of this run has executed
        r.stageElapsed += dt;
        const pending = d.queue.some((q) => q.runId === r.id) || d.workers.some((w) => w.runId === r.id && w.status === 'busy');
        if (r.total > 0 && !pending) {
          r.stageDurations[r.stage] = r.stageElapsed;
          advanceStage(d, r);
        }
        continue;
      }
      r.stageElapsed += dt;
      if (r.stageElapsed >= r.stageDurations[r.stage]) {
        // infrastructure steps can fail rarely
        const failChance = pipelineStages[r.stage] === 'Install' || pipelineStages[r.stage] === 'Browsers' ? 0.03 : pipelineStages[r.stage] === 'Build' ? 0.04 : 0;
        if (rand() < failChance) {
          r.status = 'failed';
          r.failedStage = r.stage;
          r.finishedAt = d.time;
          log(d, 'cicd', 'error', `Pipeline #${r.id} failed at "${pipelineStages[r.stage]}"`);
          pulse(d, 'cicd', 'hq', COLORS.failed, 1.4);
          continue;
        }
        advanceStage(d, r);
      }
    }
  };

  const advanceStage = (d: Draft, r: PipelineRun) => {
    r.stage++;
    r.stageElapsed = 0;
    if (r.stage === testStageIndex) {
      const tests = d.tests;
      r.total = tests.length;
      for (const t of tests) d.queue.push({ testId: t.id, runId: r.id });
      log(d, 'exec', 'info', `Pipeline #${r.id}: ${tests.length} tests queued for execution`);
      pulse(d, 'cicd', 'exec', COLORS.blue, 1.6);
    }
    if (r.stage >= pipelineStages.length) {
      r.stage = pipelineStages.length - 1;
      r.finishedAt = d.time;
      r.status = r.failed > 0 ? 'failed' : 'success';
      const dur = r.finishedAt - (r.startedAt ?? r.createdAt);
      const point: HistoryPoint = {
        label: `#${r.id}`,
        source: 'live',
        passRate: r.executed ? (r.passed + r.flaky) / r.executed : 0,
        passed: r.passed,
        failed: r.failed,
        flaky: r.flaky,
        total: r.executed,
        durationSec: dur,
        byCategory: r.byCategory,
      };
      d.history = [...d.history, point].slice(-60);
      log(
        d,
        'cicd',
        r.status === 'success' ? 'success' : 'error',
        `Pipeline #${r.id} ${r.status === 'success' ? 'passed' : 'failed'} — ${r.passed + r.flaky}/${r.executed} passed, ${r.flaky} flaky (${dur.toFixed(0)}s)`,
      );
      pulse(d, 'reporting', 'hq', r.status === 'success' ? COLORS.cyan : COLORS.failed, 1.5);
    }
  };

  // ---------------- execution
  const browserFor = (d: Draft, t: SimTest) => {
    if (t.category === 'api') return null;
    const avail = d.envs.filter((e) => e.kind === 'browser' && e.available);
    return avail.length ? pick(avail) : d.envs.find((e) => e.kind === 'browser') ?? null;
  };

  const stepWorkers = (d: Draft, dt: number) => {
    for (const w of d.workers) {
      if (w.status === 'busy') {
        w.elapsed += dt;
        if (w.elapsed >= w.duration) finishTest(d, w);
      }
      if (w.status === 'idle' && d.queue.length) {
        const item = d.queue.shift()!;
        const t = d.tests.find((x) => x.id === item.testId);
        if (!t) continue;
        const browser = browserFor(d, t);
        const dep = d.envs.find((e) => e.id === t.dependency);
        w.status = 'busy';
        w.testId = t.id;
        w.runId = item.runId;
        w.env = browser?.name ?? dep?.name ?? 'node';
        w.elapsed = 0;
        t.running = true;
        if (browser) browser.uses++;
        if (dep) dep.uses++;

        // decide the outcome up front
        let outcome: RunStatus = 'passed';
        let message: string | null = null;
        let mult = 0.7 + rand() * 0.6;
        if ((browser && !browser.available) || (dep && !dep.available)) {
          outcome = 'broken';
          const down = browser && !browser.available ? browser : dep!;
          message = down.kind === 'browser' ? `Error: browserType.launch: ${down.name} executable unavailable` : `Error: connect ECONNREFUSED ${down.name}`;
          mult = 0.3;
        } else if (t.regression) {
          outcome = 'failed';
          message = t.regression;
          mult = 1.5; // waits for timeout
        } else if (rand() < t.flakiness) {
          // first attempt failed, retry (retries: 1)
          if (rand() < 0.8) {
            outcome = 'flaky';
            message = 'Passed on retry #1 — ' + pick(REGRESSION_MESSAGES);
            mult *= 2;
          } else {
            outcome = 'failed';
            message = pick(REGRESSION_MESSAGES);
            mult *= 2;
          }
        } else if (rand() < REGRESSION_CHANCE && !t.generated) {
          t.regression = pick(REGRESSION_MESSAGES);
          outcome = 'failed';
          message = t.regression;
          mult = 1.5;
        }
        w.outcome = outcome;
        w.message = message;
        w.duration = Math.max(0.5, (t.baseDurationMs / 1000) * TIME_COMPRESSION * mult + (dep?.latencyMs ?? 0) / 1000);
        pulse(d, 'exec', t.category, COLORS.cyan, 0.7);
      }
    }
  };

  const finishTest = (d: Draft, w: Worker) => {
    const t = d.tests.find((x) => x.id === w.testId);
    const outcome = w.outcome ?? 'passed';
    const failed = outcome === 'failed' || outcome === 'broken';
    w.executed++;
    if (failed) w.failures++;
    w.lastOutcome = outcome;
    w.flashUntil = d.time + 0.6;
    d.executedTotal++;
    d.executionStamps = [...d.executionStamps.filter((s) => d.time - s < 60), d.time];
    if (t) {
      t.running = false;
      t.runs++;
      t.lastStatus = outcome;
      t.lastDurationMs = Math.round((w.duration / TIME_COMPRESSION) * 1000);
      t.lastMessage = w.message;
      t.recent = [...t.recent, outcome].slice(-12);
      if (failed) t.failed++;
      else t.passed++;
      if (outcome === 'flaky') t.flakyRuns++;
      pulse(d, t.category, 'reporting', failed ? COLORS.failed : outcome === 'flaky' ? COLORS.flaky : COLORS.violet, 0.6);
    }
    const run = d.runs.find((r) => r.id === w.runId);
    if (run && t) {
      run.executed++;
      if (failed) {
        run.failed++;
        run.byCategory[t.category].failed++;
      } else {
        run.byCategory[t.category].passed++;
        if (outcome === 'flaky') run.flaky++;
        else run.passed++;
      }
    }
    if (t && (failed || outcome === 'flaky')) openDefect(d, t, outcome, w.message ?? 'Unknown failure');
    w.status = 'idle';
    w.testId = null;
    w.runId = null;
    w.outcome = null;
  };

  const openDefect = (d: Draft, t: SimTest, outcome: RunStatus, message: string) => {
    if (d.defects.some((x) => x.testId === t.id && x.status !== 'resolved')) return;
    const kind: Defect['kind'] = outcome === 'broken' ? 'environment' : outcome === 'flaky' ? 'flaky' : 'regression';
    // flaky passes only open a defect when the test is flaky often enough to matter
    if (kind === 'flaky' && t.flakyRuns < 2) return;
    const id = d.nextDefectId++;
    d.defects.push({
      id,
      testId: t.id,
      title: t.title,
      category: t.category,
      kind,
      status: 'new',
      message,
      rootCause: null,
      agentId: null,
      createdAt: d.time,
      resolvedAt: null,
    });
    d.defects = d.defects.slice(-80);
    log(d, 'defects', kind === 'flaky' ? 'warn' : 'error', `DEF-${id} ${kind}: "${t.title}"`);
    pulse(d, 'exec', 'defects', COLORS.failed, 1.2);
  };

  // ---------------- environments
  const stepEnvs = (d: Draft, dt: number, chaos: boolean) => {
    for (const e of d.envs) {
      if (!e.available && e.outageUntil !== null && d.time >= e.outageUntil) {
        e.available = true;
        e.outageUntil = null;
        log(d, 'infra', 'success', `${e.name} recovered`);
        pulse(d, 'infra', 'exec', COLORS.cyan);
      }
      if (e.kind === 'service') e.latencyMs = Math.max(20, e.latencyMs + (rand() - 0.5) * 20 * dt);
    }
    if (chaos && rand() < OUTAGE_CHANCE_PER_SEC * dt) outage(d, pick(d.envs.filter((e) => e.available && e.kind !== 'browser')) ?? null);
    // environment defects auto-resolve once dependency is back
    for (const def of d.defects) {
      if (def.kind !== 'environment' || def.status === 'resolved') continue;
      const t = d.tests.find((x) => x.id === def.testId);
      const dep = t && d.envs.find((e) => e.id === t.dependency);
      if (dep?.available && d.envs.filter((e) => e.kind === 'browser').some((e) => e.available)) {
        def.status = 'resolved';
        def.rootCause = def.rootCause ?? ROOT_CAUSES.environment[0];
        def.resolvedAt = d.time;
      }
    }
  };

  const outage = (d: Draft, e: Env | null, seconds = 12 + rand() * 14) => {
    if (!e) return;
    e.available = false;
    e.outageUntil = d.time + seconds;
    log(d, 'infra', 'error', `Outage: ${e.name} unavailable (~${Math.round(seconds)}s)`);
    pulse(d, 'infra', 'exec', COLORS.failed, 1.3);
  };

  // ---------------- agents
  const sendAgent = (_d: Draft, a: Agent, to: DistrictId, task: string, ref: string | null, phase: string) => {
    a.from = a.location;
    a.to = to;
    a.task = task;
    a.ref = ref;
    a.phase = phase;
    const dist = distance(a.from, to);
    a.travelTime = Math.max(0.8, dist / AGENT_SPEED);
    a.travel = a.from === to ? 1 : 0;
    a.status = 'travelling';
    a.workElapsed = 0;
  };

  const startWork = (a: Agent, seconds: number) => {
    a.status = 'working';
    a.workElapsed = 0;
    a.workDuration = seconds;
  };

  const goHome = (d: Draft, a: Agent) => {
    if (a.location === 'ai') {
      a.status = 'idle';
      a.task = null;
      a.ref = null;
      a.phase = null;
      return;
    }
    sendAgent(d, a, 'ai', 'Returning to hub', null, 'home');
  };

  const uncoveredPages = (d: Draft) => inventory.pageObjects.filter((p) => !d.coveredPages.includes(p.file) && p.kind === 'page');

  const assignAgents = (d: Draft, autoGenerate: boolean) => {
    for (const a of d.agents) {
      const free = a.status === 'idle' || (a.status === 'travelling' && a.phase === 'home');
      if (!free) continue;
      if (a.role === 'investigator') {
        const def = d.defects.find((x) => x.status === 'new' && x.kind !== 'environment');
        if (def) {
          def.status = 'investigating';
          def.agentId = a.id;
          sendAgent(d, a, 'defects', `Investigating DEF-${def.id}`, String(def.id), 'investigate');
          log(d, 'ai', 'ai', `${a.name} dispatched to investigate DEF-${def.id}`);
          pulse(d, 'ai', 'defects', a.color);
        }
      } else if (a.role === 'maintainer') {
        const def = d.defects.find((x) => x.status === 'diagnosed');
        if (def) {
          def.status = 'fixing';
          def.agentId = a.id;
          sendAgent(d, a, def.category, `${pick(FIX_ACTIONS[def.kind])} for DEF-${def.id}`, String(def.id), 'fix');
          log(d, 'ai', 'ai', `${a.name} healing "${def.title}"`);
        }
      } else if (a.role === 'generator') {
        const target = uncoveredPages(d)[0];
        // generate eagerly while page objects lack coverage, then only occasional edge cases
        const interval = target ? 22 : 75;
        if (autoGenerate && d.generatedCount < MAX_GENERATED && d.time - d.lastGenerate > interval) {
          d.lastGenerate = d.time;
          const cat: Category = target ? (/login|end-to-end/i.test(target.className) ? 'e2e' : 'ui') : pick(['ui', 'api', 'integration', 'e2e'] as Category[]);
          sendAgent(d, a, cat, target ? `Generating tests for ${target.className}` : `Generating ${cat.toUpperCase()} edge-case test`, target?.file ?? null, 'generate');
          log(d, 'ai', 'ai', `${a.name} started test generation${target ? ` for uncovered ${target.className}` : ''}`);
        }
      } else if (a.role === 'analyst') {
        const finished = d.runs.filter((r) => r.finishedAt !== null);
        const latest = finished[finished.length - 1];
        if (latest && latest.finishedAt! > d.lastAnalysis) {
          d.lastAnalysis = latest.finishedAt!;
          sendAgent(d, a, 'reporting', `Analyzing trends of pipeline #${latest.id}`, String(latest.id), 'analyze');
        }
      }
    }
  };

  const stepAgents = (d: Draft, dt: number) => {
    for (const a of d.agents) {
      if (a.status === 'travelling') {
        a.travel = Math.min(1, a.travel + dt / a.travelTime);
        if (a.travel >= 1) {
          a.location = a.to;
          if (a.phase === 'home') {
            a.status = 'idle';
            a.task = null;
            a.ref = null;
            a.phase = null;
          } else startWork(a, a.phase === 'generate' ? 6 + rand() * 3 : a.phase === 'fix' ? 4 + rand() * 3 : 3 + rand() * 2.5);
        }
      } else if (a.status === 'working') {
        a.workElapsed += dt;
        if (a.workElapsed >= a.workDuration) completeWork(d, a);
      }
    }
  };

  const completeWork = (d: Draft, a: Agent) => {
    a.completed++;
    if (a.phase === 'investigate') {
      const def = d.defects.find((x) => String(x.id) === a.ref);
      if (def) {
        def.rootCause = pick(ROOT_CAUSES[def.kind]);
        def.status = 'diagnosed';
        def.agentId = null;
        d.diagnosed++;
        log(d, 'defects', 'ai', `${a.name}: DEF-${def.id} root cause → ${def.rootCause}`);
      }
    } else if (a.phase === 'fix') {
      const def = d.defects.find((x) => String(x.id) === a.ref);
      if (def) {
        const t = d.tests.find((x) => x.id === def.testId);
        if (t) {
          t.regression = null;
          t.flakiness = Math.max(0.005, t.flakiness * 0.4);
          t.flakyRuns = 0;
        }
        def.status = 'resolved';
        def.resolvedAt = d.time;
        d.fixesApplied++;
        log(d, def.category, 'success', `${a.name} healed "${def.title}" — will verify next run`);
        pulse(d, def.category, 'hq', COLORS.purple);
      }
    } else if (a.phase === 'generate') {
      const page = inventory.pageObjects.find((p) => p.file === a.ref);
      const cat = a.location as Category;
      const n = d.generatedCount + 1;
      const name = page ? page.className.replace(/(Page|Fragment)$/, '') : `${cat.toUpperCase()} boundary`;
      const title = page ? `AI · ${name} renders and core interactions work` : `AI · ${name} scenario ${n}`;
      const base = d.tests.find((t) => t.category === cat) ?? d.tests[0];
      const newTest: SimTest = {
        ...base,
        id: `ai-generated/${cat}/${n}`,
        title,
        describe: 'AI generated',
        file: page ? page.file.replace(/pages\/.*$/, `tests/ai-generated/${name.toLowerCase()}.tests.ts`) : `ai-generated/${cat}-${n}.tests.ts`,
        line: 1,
        generated: true,
        tags: ['ai-generated'],
        flakiness: 0.02 + rand() * 0.04,
        regression: null,
        historicalRuns: 0,
        runs: 0,
        passed: 0,
        failed: 0,
        flakyRuns: 0,
        lastStatus: 'never',
        lastDurationMs: null,
        lastMessage: null,
        recent: [],
        running: false,
      };
      d.tests = [...d.tests, newTest];
      if (page) d.coveredPages = [...d.coveredPages, page.file];
      d.generatedCount++;
      log(d, cat, 'ai', `${a.name} generated "${title}"${page ? ' — coverage up' : ''}`);
      pulse(d, cat, 'hq', COLORS.purple);
    } else if (a.phase === 'analyze') {
      const flaky = d.tests.filter((t) => t.flakyRuns > 0 || t.recent.slice(-6).some((s) => s === 'flaky')).length;
      const failing = d.tests.filter((t) => t.lastStatus === 'failed' || t.lastStatus === 'broken').length;
      log(d, 'reporting', 'ai', `${a.name}: ${failing} failing, ${flaky} flaky tests flagged; stability report published`);
      pulse(d, 'reporting', 'hq', a.color);
    }
    a.phase = null;
    a.task = null;
    goHome(d, a);
  };

  const initialCovered = inventory.pageObjects.filter((p) => p.covered).map((p) => p.file);

  return {
    time: 0,
    speed: 1,
    paused: false,
    effects: true,
    tests: initialTests,
    envs: initialEnvs,
    runs: [],
    nextRunId: 1,
    queue: [],
    workers: Array.from({ length: WORKER_COUNT }, (_, i) => makeWorker(i)),
    defects: [],
    nextDefectId: 101,
    agents: AGENT_DEFS.map(makeAgent),
    history: initialHistory,
    events: [
      {
        id: 0,
        t: 0,
        district: 'hq',
        level: 'info',
        text: `Loaded ${initialTests.length} tests from ${inventory.projects.length} projects · ${inventory.results.totalResults} historical Allure results`,
      },
    ],
    nextEventId: 1,
    pulses: [],
    nextPulseId: 1,
    coveredPages: initialCovered,
    lastAutoTrigger: -AUTO_TRIGGER_EVERY + 2,
    lastGenerate: 0,
    lastAnalysis: 0,
    executedTotal: 0,
    executionStamps: [],
    generatedCount: 0,
    fixesApplied: 0,
    diagnosed: 0,
    autoPipeline: true,
    chaos: true,

    hovered: null,
    selected: null,
    selectedItem: null,
    hoveredItem: null,
    cameraResetToken: 0,

    tick: (dtReal) => {
      const s = get();
      if (s.paused) return;
      const dt = Math.min(0.25, dtReal) * s.speed;
      const d = draft();
      d.time += dt;
      if (s.autoPipeline) {
        const active = d.runs.some((r) => r.status === 'running' || r.status === 'queued');
        if (!active && d.time - d.lastAutoTrigger > AUTO_TRIGGER_EVERY) {
          d.lastAutoTrigger = d.time;
          enqueueRun(d, pick(['push', 'pull_request', 'schedule']));
        }
      }
      stepPipeline(d, dt);
      stepWorkers(d, dt);
      stepEnvs(d, dt, s.chaos);
      assignAgents(d, s.autoPipeline);
      stepAgents(d, dt);
      d.pulses = d.pulses.filter((p) => d.time - p.born < 2.2);
      set(d);
    },

    triggerPipeline: (trigger = 'manual (workflow_dispatch)') => {
      const d = draft();
      d.lastAutoTrigger = d.time;
      enqueueRun(d, trigger);
      set(d);
    },

    runSingleTest: (testId) => {
      const d = draft();
      const t = d.tests.find((x) => x.id === testId);
      if (!t) return;
      d.queue.unshift({ testId, runId: 0 });
      log(d, 'exec', 'info', `Ad-hoc run: "${t.title}" queued`);
      set(d);
    },

    toggleEnv: (envId) => {
      const d = draft();
      const e = d.envs.find((x) => x.id === envId);
      if (!e) return;
      if (e.available) outage(d, e, 9999);
      else {
        e.available = true;
        e.outageUntil = null;
        log(d, 'infra', 'success', `${e.name} restored manually`);
      }
      set(d);
    },

    injectOutage: () => {
      const d = draft();
      outage(d, pick(d.envs.filter((e) => e.available)) ?? null);
      set(d);
    },

    setWorkers: (n) => {
      const d = draft();
      const count = Math.max(1, Math.min(16, n));
      if (count > d.workers.length) {
        for (let i = d.workers.length; i < count; i++) d.workers.push(makeWorker(i));
        log(d, 'exec', 'info', `Scaled up to ${count} workers`);
      } else if (count < d.workers.length) {
        const removed = d.workers.slice(count);
        for (const w of removed) {
          if (w.status === 'busy' && w.testId) {
            d.queue.unshift({ testId: w.testId, runId: w.runId ?? 0 });
            const t = d.tests.find((x) => x.id === w.testId);
            if (t) t.running = false;
          }
        }
        d.workers = d.workers.slice(0, count);
        log(d, 'exec', 'info', `Scaled down to ${count} workers`);
      }
      set(d);
    },

    requestGeneration: () => {
      const d = draft();
      const a = d.agents.find((x) => x.role === 'generator');
      if (!a) return;
      if (a.status !== 'idle' && a.phase !== 'home') {
        log(d, 'ai', 'warn', `${a.name} is busy: ${a.task}`);
      } else if (d.generatedCount >= MAX_GENERATED) {
        log(d, 'ai', 'warn', 'Generation budget reached');
      } else {
        d.lastGenerate = -999;
        set(d);
        // reuse normal assignment with generation forced
        const d2 = draft();
        assignAgents(d2, true);
        set(d2);
        return;
      }
      set(d);
    },

    setSpeed: (speed) => set({ speed }),
    togglePause: () => set((s) => ({ paused: !s.paused })),
    toggleEffects: () => set((s) => ({ effects: !s.effects })),
    toggleAutoPipeline: () => set((s) => ({ autoPipeline: !s.autoPipeline })),
    toggleChaos: () => set((s) => ({ chaos: !s.chaos })),
    hover: (hovered) => set({ hovered }),
    hoverItem: (hoveredItem) => set({ hoveredItem }),
    select: (selected, item = null) => set({ selected, selectedItem: item }),
    selectItem: (selectedItem) => set({ selectedItem }),
    resetCamera: () => set((s) => ({ selected: null, selectedItem: null, cameraResetToken: s.cameraResetToken + 1 })),
  };
});

// ---------------------------------------------------------------- derived metrics
export function passRateOf(tests: SimTest[]) {
  const executed = tests.filter((t) => t.lastStatus !== 'never' && t.lastStatus !== 'skipped');
  if (!executed.length) return 0;
  return executed.filter((t) => t.lastStatus === 'passed' || t.lastStatus === 'flaky').length / executed.length;
}

export function categoryStats(tests: SimTest[], cat: Category) {
  const list = tests.filter((t) => t.category === cat);
  const passed = list.filter((t) => t.lastStatus === 'passed').length;
  const flaky = list.filter((t) => t.lastStatus === 'flaky').length;
  const failed = list.filter((t) => t.lastStatus === 'failed' || t.lastStatus === 'broken').length;
  const never = list.filter((t) => t.lastStatus === 'never').length;
  const running = list.filter((t) => t.running).length;
  const durations = list.map((t) => t.lastDurationMs).filter((x): x is number => x !== null);
  const avgMs = durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : 0;
  const totalMs = durations.reduce((a, b) => a + b, 0);
  return { list, total: list.length, passed, flaky, failed, never, running, avgMs, totalMs, passRate: passRateOf(list) };
}

export function coverageOf(coveredPages: string[]) {
  const pages = inventory.pageObjects.filter((p) => p.kind === 'page');
  const covered = pages.filter((p) => coveredPages.includes(p.file)).length;
  const frags = inventory.pageObjects.filter((p) => p.kind === 'fragment');
  const coveredFrags = frags.filter((p) => coveredPages.includes(p.file)).length;
  return {
    ratio: (covered + coveredFrags) / Math.max(1, pages.length + frags.length),
    pages: pages.length,
    coveredPages: covered,
    fragments: frags.length,
    coveredFragments: coveredFrags,
  };
}

export function healthOf(s: Pick<SimState, 'tests' | 'envs' | 'defects'>) {
  const pr = passRateOf(s.tests);
  const envAvail = s.envs.filter((e) => e.available).length / Math.max(1, s.envs.length);
  const open = s.defects.filter((d) => d.status !== 'resolved').length;
  const defectScore = Math.max(0, 1 - open / Math.max(4, s.tests.length * 0.12));
  const flakyRatio = s.tests.filter((t) => t.recent.slice(-5).includes('flaky')).length / Math.max(1, s.tests.length);
  const stability = 1 - Math.min(1, flakyRatio * 3);
  const anyRun = s.tests.some((t) => t.lastStatus !== 'never');
  return Math.round(100 * ((anyRun ? 0.45 * pr : 0.45 * 0.8) + 0.2 * envAvail + 0.2 * defectScore + 0.15 * stability));
}

export function throughputPerMin(stamps: number[], time: number) {
  const window = Math.min(60, Math.max(5, time));
  return (stamps.filter((t) => time - t < window).length / window) * 60;
}

export const statusColor = (s: RunStatus | 'never' | 'running') =>
  s === 'passed'
    ? COLORS.passed
    : s === 'flaky'
      ? COLORS.flaky
      : s === 'failed' || s === 'broken'
        ? COLORS.failed
        : s === 'running'
          ? COLORS.running
          : s === 'skipped'
            ? '#64748b'
            : COLORS.never;
