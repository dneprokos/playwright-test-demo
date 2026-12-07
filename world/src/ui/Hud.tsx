import { inventory } from '../data/inventory';
import type { DistrictId } from '../data/types';
import { coverageOf, healthOf, passRateOf, throughputPerMin, useSim } from '../sim/store';
import { DISTRICT_ORDER, DISTRICTS } from '../world/layout';
import { clock, pct } from './format';

export function TopBar() {
  const time = useSim((s) => Math.floor(s.time));
  const tests = useSim((s) => s.tests.length);
  const coverage = useSim((s) => coverageOf(s.coveredPages).ratio);
  const health = useSim((s) => healthOf(s));
  const passRate = useSim((s) => (s.tests.some((t) => t.lastStatus !== 'never') ? passRateOf(s.tests) : null));
  const last = useSim((s) => {
    const r = [...s.runs].reverse().find((x) => x.finishedAt !== null);
    return r ? `#${r.id} ${r.status}` : null;
  });
  const running = useSim((s) => s.runs.find((r) => r.status === 'running')?.id ?? null);
  const tpm = useSim((s) => Math.round(throughputPerMin(s.executionStamps, s.time)));

  return (
    <header className="topbar">
      <div className="brand">
        <div className="logo" aria-hidden>
          <span />
          <span />
          <span />
        </div>
        <div>
          <h1>Automation World</h1>
          <p className="muted">
            {inventory.repo.name} · <span className="mono">{inventory.repo.branch}</span> @ <span className="mono">{inventory.repo.commit}</span> · sim {clock(time)}
          </p>
        </div>
      </div>
      <div className="kpis">
        <Kpi label="Automated tests" value={String(tests)} onClick={() => useSim.getState().select('hq')} />
        <Kpi label="Coverage" value={pct(coverage)} hint="Page objects exercised by tests" onClick={() => useSim.getState().select('hq')} />
        <Kpi label="Health" value={String(health)} tone={health >= 80 ? 'good' : health >= 60 ? 'warn' : 'bad'} onClick={() => useSim.getState().select('hq')} />
        <Kpi label="Pass rate" value={passRate === null ? '—' : pct(passRate)} tone={passRate === null ? undefined : passRate >= 0.95 ? 'good' : passRate >= 0.8 ? 'warn' : 'bad'} onClick={() => useSim.getState().select('reporting')} />
        <Kpi
          label="Last execution"
          value={running ? `#${running} running` : last ?? 'none'}
          tone={running ? 'live' : last?.includes('success') ? 'good' : last ? 'bad' : undefined}
          onClick={() => useSim.getState().select('cicd')}
        />
        <Kpi label="Activity" value={`${tpm}/min`} hint="Tests executed per minute (sim time)" onClick={() => useSim.getState().select('exec')} />
      </div>
    </header>
  );
}

function Kpi({ label, value, tone, hint, onClick }: { label: string; value: string; tone?: string; hint?: string; onClick?: () => void }) {
  return (
    <button className="kpi" onClick={onClick} title={hint}>
      <span className="kpi-label">{label}</span>
      <span className={`kpi-value ${tone ?? ''}`}>{value}</span>
    </button>
  );
}

export function DistrictNav() {
  const selected = useSim((s) => s.selected);
  const alerts = useSim((s) => {
    const a: Partial<Record<DistrictId, string>> = {};
    if (s.defects.some((d) => d.status !== 'resolved')) a.defects = 'bad';
    if (s.envs.some((e) => !e.available)) a.infra = 'bad';
    if (s.runs.some((r) => r.status === 'running')) a.cicd = 'live';
    if (s.workers.some((w) => w.status === 'busy')) a.exec = 'live';
    if (s.agents.some((x) => x.status !== 'idle')) a.ai = 'ai';
    for (const c of ['ui', 'api', 'integration', 'e2e'] as const) {
      if (s.tests.some((t) => t.category === c && (t.lastStatus === 'failed' || t.lastStatus === 'broken'))) a[c] = 'bad';
    }
    return JSON.stringify(a);
  });
  const parsed = JSON.parse(alerts) as Partial<Record<DistrictId, string>>;
  return (
    <nav className="nav" aria-label="Districts">
      {DISTRICT_ORDER.map((id, i) => (
        <button
          key={id}
          className={`nav-item ${selected === id ? 'active' : ''}`}
          onClick={() => useSim.getState().select(selected === id ? null : id)}
          onMouseEnter={() => useSim.getState().hover(id)}
          onMouseLeave={() => useSim.getState().hover(null)}
          style={{ ['--accent' as string]: DISTRICTS[id].accent }}
          title={`${DISTRICTS[id].name} (${i < 9 ? i + 1 : i === 9 ? 0 : '-'})`}
        >
          <span className={`status-dot ${parsed[id] ?? ''}`} />
          <span className="nav-name">{DISTRICTS[id].name}</span>
          <kbd>{i < 9 ? i + 1 : i === 9 ? 0 : ''}</kbd>
        </button>
      ))}
    </nav>
  );
}

const SPEEDS = [0.5, 1, 2, 4];

export function Controls() {
  const paused = useSim((s) => s.paused);
  const speed = useSim((s) => s.speed);
  const effects = useSim((s) => s.effects);
  const auto = useSim((s) => s.autoPipeline);
  const chaos = useSim((s) => s.chaos);
  const workers = useSim((s) => s.workers.length);
  const st = useSim.getState;
  return (
    <div className="controls panel">
      <div className="control-row">
        <button className="icon-btn" onClick={() => st().togglePause()} title="Pause / resume (Space)">
          {paused ? '▶' : '❚❚'}
        </button>
        <div className="seg" role="group" aria-label="Simulation speed">
          {SPEEDS.map((s) => (
            <button key={s} className={speed === s ? 'on' : ''} onClick={() => st().setSpeed(s)}>
              {s}×
            </button>
          ))}
        </div>
        <button className="icon-btn" onClick={() => st().resetCamera()} title="Reset view (R)">
          ⌂
        </button>
      </div>
      <div className="control-row">
        <button className="btn primary" onClick={() => st().triggerPipeline()}>
          Run pipeline
        </button>
        <button className="btn" onClick={() => st().requestGeneration()}>
          AI: generate test
        </button>
        <button className="btn danger" onClick={() => st().injectOutage()}>
          Inject outage
        </button>
      </div>
      <div className="control-row small">
        <label className="stepper">
          Workers
          <button onClick={() => st().setWorkers(workers - 1)} aria-label="Fewer workers">
            −
          </button>
          <b>{workers}</b>
          <button onClick={() => st().setWorkers(workers + 1)} aria-label="More workers">
            +
          </button>
        </label>
        <Toggle on={auto} onClick={() => st().toggleAutoPipeline()} label="Auto CI" />
        <Toggle on={chaos} onClick={() => st().toggleChaos()} label="Chaos" />
        <Toggle on={effects} onClick={() => st().toggleEffects()} label="Glow" />
      </div>
    </div>
  );
}

function Toggle({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button className={`toggle ${on ? 'on' : ''}`} onClick={onClick} aria-pressed={on}>
      <span className="knob" />
      {label}
    </button>
  );
}

export function EventFeed() {
  const events = useSim((s) => s.events);
  return (
    <div className="feed panel" aria-live="polite">
      <div className="panel-title">Live activity</div>
      <ul>
        {events.slice(0, 9).map((e) => (
          <li key={e.id} className={e.level} onClick={() => useSim.getState().select(e.district)}>
            <span className="time mono">{clock(e.t)}</span>
            <span className="tag" style={{ ['--accent' as string]: DISTRICTS[e.district].accent }}>
              {DISTRICTS[e.district].short}
            </span>
            <span className="text">{e.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Legend() {
  return (
    <div className="legend">
      <span>
        <i className="chip passed" /> passed
      </span>
      <span>
        <i className="chip flaky" /> flaky
      </span>
      <span>
        <i className="chip failed" /> failed
      </span>
      <span>
        <i className="chip running" /> running
      </span>
      <span>
        <i className="chip never" /> not run
      </span>
      <span className="muted">· Real: {inventory.tests.length} tests, {inventory.results.totalResults} Allure results · Simulated: live execution & agents</span>
    </div>
  );
}
