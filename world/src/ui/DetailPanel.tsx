import { useMemo, useState, type ReactNode } from 'react';
import { inventory, pipelineStages, pipelineSteps, projectLabel, skippedTests, testStageIndex, workflowMeta } from '../data/inventory';
import type { Category, DefectStatus, DistrictId, SimTest } from '../data/types';
import { categoryStats, coverageOf, healthOf, passRateOf, statusColor, throughputPerMin, useSim } from '../sim/store';
import { DEFECT_COLORS } from '../world/districts/DefectCenter';
import { CATEGORIES, DISTRICTS } from '../world/layout';
import { HistoryBars, Sparkline, StackBar, StatusChips } from './Charts';
import { clock, pct, secs } from './format';

export function DetailPanel() {
  const selected = useSim((s) => s.selected);
  const item = useSim((s) => s.selectedItem);
  if (!selected) return null;
  const meta = DISTRICTS[selected];
  return (
    <aside className="detail panel" style={{ ['--accent' as string]: meta.accent }} aria-label={`${meta.name} details`}>
      <header className="detail-head">
        <div>
          <div className="eyebrow">{item ? <button className="link" onClick={() => useSim.getState().selectItem(null)}>← {meta.name}</button> : 'District'}</div>
          <h2>{item ? itemTitle(item.type) : meta.name}</h2>
          {!item && <p className="muted">{meta.description}</p>}
        </div>
        <button className="icon-btn" onClick={() => useSim.getState().select(null)} aria-label="Close panel" title="Close (Esc)">
          ✕
        </button>
      </header>
      <div className="detail-body">{item ? <ItemDetail /> : <DistrictDetail id={selected} />}</div>
    </aside>
  );
}

const ITEM_TITLES: Record<string, string> = { test: 'Test case', worker: 'Execution worker', agent: 'AI agent', defect: 'Defect', run: 'Pipeline run', env: 'Environment' };
const itemTitle = (t: string) => ITEM_TITLES[t] ?? t;

function DistrictDetail({ id }: { id: DistrictId }) {
  switch (id) {
    case 'hq':
      return <HqDetail />;
    case 'ui':
    case 'api':
    case 'integration':
    case 'e2e':
      return <CategoryDetail cat={id} />;
    case 'cicd':
      return <CicdDetail />;
    case 'exec':
      return <ExecDetail />;
    case 'reporting':
      return <ReportingDetail />;
    case 'ai':
      return <AiDetail />;
    case 'defects':
      return <DefectsDetail />;
    case 'infra':
      return <InfraDetail />;
  }
}

// ------------------------------------------------------------------ building blocks
function Stats({ items }: { items: [string, ReactNode, string?][] }) {
  return (
    <div className="stats">
      {items.map(([k, v, tone]) => (
        <div className="stat" key={k}>
          <span className="stat-label">{k}</span>
          <span className={`stat-value ${tone ?? ''}`}>{v}</span>
        </div>
      ))}
    </div>
  );
}

function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="section">
      <div className="section-title">
        <span>{title}</span>
        {aside}
      </div>
      {children}
    </section>
  );
}

const dot = (status: string) => <span className="status-dot inline" style={{ background: statusColor(status as SimTest['lastStatus']) }} />;

// ------------------------------------------------------------------ HQ
function HqDetail() {
  const s = useSim();
  const cov = coverageOf(s.coveredPages);
  const health = healthOf(s);
  const last = [...s.runs].reverse().find((r) => r.finishedAt !== null);
  const uncovered = inventory.pageObjects.filter((p) => !s.coveredPages.includes(p.file));
  return (
    <>
      <Stats
        items={[
          ['Automated tests', s.tests.length],
          ['Coverage', pct(cov.ratio)],
          ['Framework health', health, health >= 80 ? 'good' : health >= 60 ? 'warn' : 'bad'],
          ['Last execution', last ? `#${last.id} ${last.status}` : '—', last?.status === 'success' ? 'good' : last ? 'bad' : ''],
          ['Activity', `${throughputPerMin(s.executionStamps, s.time).toFixed(0)}/min`],
          ['Executed (session)', s.executedTotal],
        ]}
      />
      <Section title="Test inventory by district">
        {CATEGORIES.map((c) => {
          const st = categoryStats(s.tests, c);
          return (
            <button key={c} className="row-btn" onClick={() => s.select(c)}>
              <span className="row-name">{DISTRICTS[c].name}</span>
              <span className="row-meta">{st.total}</span>
              <StackBar
                parts={[
                  { value: st.passed, tone: 'good', label: 'passed' },
                  { value: st.flaky, tone: 'warn', label: 'flaky' },
                  { value: st.failed, tone: 'bad', label: 'failed' },
                  { value: st.never, tone: 'none', label: 'not run' },
                ]}
              />
            </button>
          );
        })}
      </Section>
      <Section title="Projects">
        {inventory.projects.map((p) => (
          <div key={p.id} className="kv">
            <span>{p.name}</span>
            <b>{s.tests.filter((t) => t.project === p.dir).length} tests</b>
          </div>
        ))}
        {skippedTests.length > 0 && <p className="muted small">{skippedTests.length} skipped/fixme test(s) excluded from execution.</p>}
      </Section>
      <Section title={`Page-object coverage · ${cov.coveredPages}/${cov.pages} pages, ${cov.coveredFragments}/${cov.fragments} fragments`}>
        <div className="progress">
          <span style={{ width: pct(cov.ratio) }} />
        </div>
        {uncovered.length ? (
          <ul className="plain small">
            {uncovered.map((p) => (
              <li key={p.file}>
                <span className="mono">{p.className}</span> <span className="muted">— uncovered {p.kind}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="good small">Every page object is exercised.</p>
        )}
      </Section>
      <Section title="Framework core">
        <div className="kv">
          <span>Playwright</span>
          <b className="mono">{inventory.repo.playwrightVersion}</b>
        </div>
        <div className="kv">
          <span>Framework modules</span>
          <b>{inventory.infra.frameworkFiles.length}</b>
        </div>
        <div className="kv">
          <span>API facades & requests</span>
          <b>{inventory.infra.apiFacades.length}</b>
        </div>
      </Section>
      <Section title="Recent commits">
        <ul className="plain small">
          {inventory.repo.commits.slice(0, 6).map((c) => (
            <li key={c.hash}>
              <span className="mono accent">{c.hash}</span> {c.message} <span className="muted">{c.date}</span>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}

// ------------------------------------------------------------------ testing districts
function CategoryDetail({ cat }: { cat: Category }) {
  const tests = useSim((s) => s.tests);
  const history = useSim((s) => s.history);
  const select = useSim((s) => s.select);
  const [filter, setFilter] = useState<'all' | 'failed' | 'flaky' | 'ai'>('all');
  const [q, setQ] = useState('');
  const st = categoryStats(tests, cat);
  const trend = history.filter((h) => h.byCategory).map((h) => {
    const b = h.byCategory![cat];
    return b.passed + b.failed ? b.passed / (b.passed + b.failed) : 1;
  });
  const list = st.list.filter((t) => {
    if (filter === 'failed' && !(t.lastStatus === 'failed' || t.lastStatus === 'broken')) return false;
    if (filter === 'flaky' && !(t.lastStatus === 'flaky' || t.flakyRuns > 0)) return false;
    if (filter === 'ai' && !t.generated) return false;
    return !q || `${t.title} ${t.file}`.toLowerCase().includes(q.toLowerCase());
  });
  return (
    <>
      <Stats
        items={[
          ['Tests', st.total],
          ['Pass rate', st.total - st.never ? pct(st.passRate) : '—', st.passRate >= 0.95 ? 'good' : 'warn'],
          ['Passed', st.passed, 'good'],
          ['Failed', st.failed, st.failed ? 'bad' : ''],
          ['Flaky', st.flaky, st.flaky ? 'warn' : ''],
          ['Avg duration', st.avgMs ? secs(st.avgMs) : '—'],
          ['Suite time', st.totalMs ? secs(st.totalMs) : '—'],
          ['Running', st.running, st.running ? 'live' : ''],
        ]}
      />
      <StackBar
        parts={[
          { value: st.passed, tone: 'good', label: 'passed' },
          { value: st.flaky, tone: 'warn', label: 'flaky' },
          { value: st.failed, tone: 'bad', label: 'failed' },
          { value: st.never, tone: 'none', label: 'not run' },
        ]}
      />
      <Section title="Pass-rate trend (live runs)">
        <Sparkline values={trend} max={1} />
      </Section>
      <Section
        title={`Inventory (${list.length})`}
        aside={
          <div className="seg small">
            {(['all', 'failed', 'flaky', 'ai'] as const).map((f) => (
              <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
                {f === 'ai' ? 'AI' : f}
              </button>
            ))}
          </div>
        }
      >
        <input className="search" placeholder="Filter tests…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter tests" />
        <ul className="list">
          {list.map((t) => (
            <li key={t.id}>
              <button className="row-btn" onClick={() => select(cat, { type: 'test', id: t.id })}>
                {dot(t.running ? 'running' : t.lastStatus)}
                <span className="row-name">
                  {t.generated && <span className="badge ai">AI</span>}
                  {t.title}
                  <span className="row-sub mono">{t.file.split('/').slice(-1)[0]}</span>
                </span>
                <span className="row-meta">{secs(t.lastDurationMs)}</span>
              </button>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}

// ------------------------------------------------------------------ CI/CD
function CicdDetail() {
  const runs = useSim((s) => s.runs);
  const select = useSim((s) => s.select);
  const current = runs.find((r) => r.status === 'running');
  const done = runs.filter((r) => r.finishedAt !== null);
  const durations = done.map((r) => (r.finishedAt ?? 0) - (r.startedAt ?? r.createdAt));
  return (
    <>
      <Stats
        items={[
          ['Running', runs.filter((r) => r.status === 'running').length, 'live'],
          ['Queued', runs.filter((r) => r.status === 'queued').length],
          ['Succeeded', done.filter((r) => r.status === 'success').length, 'good'],
          ['Failed', done.filter((r) => r.status === 'failed').length, 'bad'],
          ['Success rate', done.length ? pct(done.filter((r) => r.status === 'success').length / done.length) : '—'],
          ['Avg duration', durations.length ? `${(durations.reduce((a, b) => a + b, 0) / durations.length).toFixed(0)}s` : '—'],
        ]}
      />
      <Section title={`Workflow · ${workflowMeta.name}`}>
        <div className="kv">
          <span>File</span>
          <b className="mono">{workflowMeta.file}</b>
        </div>
        <div className="kv">
          <span>Triggers</span>
          <b>
            {workflowMeta.triggers.join(', ') || '—'} → {workflowMeta.branches.join(', ')}
          </b>
        </div>
        {workflowMeta.node && (
          <div className="kv">
            <span>Node matrix</span>
            <b className="mono">{workflowMeta.node}</b>
          </div>
        )}
      </Section>
      <Section title={current ? `Pipeline #${current.id} · live` : 'Stages'}>
        <ol className="stages">
          {pipelineSteps.map((step, i) => {
            const state = !current ? 'pending' : i < current.stage ? 'done' : i === current.stage ? 'active' : 'pending';
            const prog =
              current && i === current.stage
                ? i === testStageIndex
                  ? current.total
                    ? current.executed / current.total
                    : 0
                  : Math.min(1, current.stageElapsed / (current.stageDurations[i] || 1))
                : state === 'done'
                  ? 1
                  : 0;
            return (
              <li key={i} className={state}>
                <span className="stage-idx">{i + 1}</span>
                <span className="stage-name">
                  {pipelineStages[i]}
                  <span className="row-sub">{step}</span>
                </span>
                <span className="mini-progress">
                  <span style={{ width: `${prog * 100}%` }} />
                </span>
              </li>
            );
          })}
        </ol>
      </Section>
      <Section title="Recent runs">
        <ul className="list">
          {[...runs]
            .reverse()
            .slice(0, 12)
            .map((r) => (
              <li key={r.id}>
                <button className="row-btn" onClick={() => select('cicd', { type: 'run', id: r.id })}>
                  <span className={`pill ${r.status}`}>{r.status}</span>
                  <span className="row-name">
                    #{r.id} · {r.trigger}
                    <span className="row-sub">
                      {r.status === 'queued' ? 'waiting' : `${pipelineStages[r.stage]} · ${r.passed + r.flaky}/${r.executed} passed`}
                    </span>
                  </span>
                  <span className="row-meta">{r.finishedAt ? `${((r.finishedAt ?? 0) - (r.startedAt ?? 0)).toFixed(0)}s` : '…'}</span>
                </button>
              </li>
            ))}
        </ul>
      </Section>
    </>
  );
}

// ------------------------------------------------------------------ Execution
function ExecDetail() {
  const s = useSim();
  const busy = s.workers.filter((w) => w.status === 'busy').length;
  return (
    <>
      <Stats
        items={[
          ['Active workers', `${busy}/${s.workers.length}`, busy ? 'live' : ''],
          ['Parallelism', pct(busy / Math.max(1, s.workers.length))],
          ['Queued tests', s.queue.length],
          ['Throughput', `${throughputPerMin(s.executionStamps, s.time).toFixed(0)}/min`],
          ['Envs available', `${s.envs.filter((e) => e.available).length}/${s.envs.length}`, s.envs.every((e) => e.available) ? 'good' : 'bad'],
          ['Executed', s.executedTotal],
        ]}
      />
      <Section
        title="Workers"
        aside={
          <span className="stepper">
            <button onClick={() => s.setWorkers(s.workers.length - 1)} aria-label="Fewer workers">
              −
            </button>
            <b>{s.workers.length}</b>
            <button onClick={() => s.setWorkers(s.workers.length + 1)} aria-label="More workers">
              +
            </button>
          </span>
        }
      >
        <div className="worker-grid">
          {s.workers.map((w) => {
            const t = s.tests.find((x) => x.id === w.testId);
            const p = w.status === 'busy' ? Math.min(1, w.elapsed / Math.max(0.01, w.duration)) : 0;
            return (
              <button key={w.id} className={`worker ${w.status}`} onClick={() => s.select('exec', { type: 'worker', id: w.id })}>
                <span className="mono">{w.name}</span>
                <span className="row-sub">{t ? t.title : 'idle'}</span>
                <span className="mini-progress">
                  <span style={{ width: `${p * 100}%` }} />
                </span>
              </button>
            );
          })}
        </div>
      </Section>
      <Section title={`Queue (${s.queue.length})`}>
        <ul className="plain small">
          {s.queue.slice(0, 8).map((q, i) => {
            const t = s.tests.find((x) => x.id === q.testId);
            return (
              <li key={i}>
                <span className="muted">{q.runId ? `#${q.runId}` : 'ad-hoc'}</span> {t?.title}
              </li>
            );
          })}
          {s.queue.length > 8 && <li className="muted">…and {s.queue.length - 8} more</li>}
          {!s.queue.length && <li className="muted">Queue empty</li>}
        </ul>
      </Section>
    </>
  );
}

// ------------------------------------------------------------------ Reporting
function ReportingDetail() {
  const tests = useSim((s) => s.tests);
  const history = useSim((s) => s.history);
  const select = useSim((s) => s.select);
  const pr = passRateOf(tests);
  const anyRun = tests.some((t) => t.lastStatus !== 'never');
  const flaky = useMemo(
    () =>
      tests
        .filter((t) => t.flakyRuns > 0 || t.recent.includes('flaky'))
        .map((t) => ({ t, rate: t.recent.filter((x) => x === 'flaky').length / Math.max(1, t.recent.length) }))
        .sort((a, b) => b.rate - a.rate),
    [tests],
  );
  const failing = tests.filter((t) => t.lastStatus === 'failed' || t.lastStatus === 'broken');
  const live = history.filter((h) => h.source === 'live');
  const stability = 1 - Math.min(1, flaky.length / Math.max(1, tests.length));
  return (
    <>
      <Stats
        items={[
          ['Pass rate', anyRun ? pct(pr) : '—', pr >= 0.95 ? 'good' : 'warn'],
          ['Failure rate', anyRun ? pct(1 - pr) : '—', pr < 0.95 ? 'bad' : ''],
          ['Flaky tests', flaky.length, flaky.length ? 'warn' : 'good'],
          ['Stability', pct(stability)],
          ['Allure results', inventory.results.totalResults],
          ['Live runs', live.length],
        ]}
      />
      <Section title="Execution history · pass rate">
        <HistoryBars points={history} />
        <p className="muted small">Dim bars: real Allure results by day ({inventory.results.sources.join(', ')}). Bright bars: live pipeline runs.</p>
      </Section>
      <Section title="Run duration trend">
        <Sparkline values={live.map((h) => h.durationSec)} />
      </Section>
      <Section title={`Flaky tests (${flaky.length})`}>
        <ul className="list">
          {flaky.slice(0, 10).map(({ t, rate }) => (
            <li key={t.id}>
              <button className="row-btn" onClick={() => select(t.category, { type: 'test', id: t.id })}>
                {dot('flaky')}
                <span className="row-name">{t.title}</span>
                <span className="row-meta">{pct(rate)}</span>
              </button>
            </li>
          ))}
          {!flaky.length && <li className="muted small">No flaky behaviour detected yet.</li>}
        </ul>
      </Section>
      <Section title={`Currently failing (${failing.length})`}>
        <ul className="list">
          {failing.slice(0, 10).map((t) => (
            <li key={t.id}>
              <button className="row-btn" onClick={() => select(t.category, { type: 'test', id: t.id })}>
                {dot('failed')}
                <span className="row-name">
                  {t.title}
                  <span className="row-sub">{t.lastMessage}</span>
                </span>
              </button>
            </li>
          ))}
          {!failing.length && <li className="muted small">All green.</li>}
        </ul>
      </Section>
    </>
  );
}

// ------------------------------------------------------------------ AI
function AiDetail() {
  const s = useSim();
  const aiEvents = s.events.filter((e) => e.level === 'ai').slice(0, 10);
  return (
    <>
      <Stats
        items={[
          ['Agents active', `${s.agents.filter((a) => a.status !== 'idle').length}/${s.agents.length}`, 'ai'],
          ['Tests generated', s.generatedCount],
          ['Diagnosed', s.diagnosed],
          ['Self-heals', s.fixesApplied, 'good'],
        ]}
      />
      <Section title="Agents" aside={<button className="btn small" onClick={() => s.requestGeneration()}>Generate test</button>}>
        <ul className="list">
          {s.agents.map((a) => (
            <li key={a.id}>
              <button className="row-btn" onClick={() => s.select('ai', { type: 'agent', id: a.id })}>
                <span className="status-dot inline" style={{ background: a.color }} />
                <span className="row-name">
                  {a.name} <span className="muted">· {a.role}</span>
                  <span className="row-sub">{a.task ?? (a.status === 'idle' ? 'Idle at hub' : a.status)}</span>
                </span>
                <span className={`pill ${a.status}`}>{a.status}</span>
              </button>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Agentic workflow">
        <ol className="flow small">
          <li>
            <b>Investigator</b> picks up new defects, inspects traces, assigns a root cause.
          </li>
          <li>
            <b>Maintainer</b> takes diagnosed defects to the owning district and heals the test (locators, waits, baselines).
          </li>
          <li>
            <b>Generator</b> targets uncovered page objects and adds tests — coverage rises.
          </li>
          <li>
            <b>Analyst</b> reviews each finished pipeline at the Reporting Tower and flags flaky tests.
          </li>
        </ol>
      </Section>
      <Section title="Recent agent activity">
        <ul className="plain small">
          {aiEvents.map((e) => (
            <li key={e.id}>
              <span className="mono muted">{clock(e.t)}</span> {e.text}
            </li>
          ))}
          {!aiEvents.length && <li className="muted">Agents waiting for work.</li>}
        </ul>
      </Section>
    </>
  );
}

// ------------------------------------------------------------------ Defects
function DefectsDetail() {
  const defects = useSim((s) => s.defects);
  const select = useSim((s) => s.select);
  const time = useSim((s) => s.time);
  const open = defects.filter((d) => d.status !== 'resolved');
  const resolved = defects.filter((d) => d.status === 'resolved');
  const mttr = resolved.length ? resolved.reduce((a, d) => a + ((d.resolvedAt ?? 0) - d.createdAt), 0) / resolved.length : null;
  const [showResolved, setShowResolved] = useState(false);
  const shown = (showResolved ? [...defects] : open).slice().reverse();
  return (
    <>
      <Stats
        items={[
          ['Open', open.length, open.length ? 'bad' : 'good'],
          ['New', open.filter((d) => d.status === 'new').length],
          ['Investigating', open.filter((d) => d.status === 'investigating').length, 'warn'],
          ['Diagnosed/fixing', open.filter((d) => d.status === 'diagnosed' || d.status === 'fixing').length, 'ai'],
          ['Resolved', resolved.length, 'good'],
          ['MTTR', mttr === null ? '—' : `${mttr.toFixed(0)}s`],
        ]}
      />
      <StackBar
        parts={[
          { value: defects.filter((d) => d.kind === 'regression').length, tone: 'bad', label: 'regression' },
          { value: defects.filter((d) => d.kind === 'flaky').length, tone: 'warn', label: 'flaky' },
          { value: defects.filter((d) => d.kind === 'environment').length, tone: 'info', label: 'environment' },
        ]}
      />
      <p className="muted small">By kind: regression · flaky · environment</p>
      <Section
        title={showResolved ? 'All defects' : 'Open defects'}
        aside={
          <button className="link" onClick={() => setShowResolved((v) => !v)}>
            {showResolved ? 'Open only' : 'Show resolved'}
          </button>
        }
      >
        <ul className="list">
          {shown.slice(0, 20).map((d) => (
            <li key={d.id}>
              <button className="row-btn" onClick={() => select('defects', { type: 'defect', id: d.id })}>
                <span className="pill" style={{ background: DEFECT_COLORS[d.status] }}>
                  {d.status}
                </span>
                <span className="row-name">
                  DEF-{d.id} · {d.title}
                  <span className="row-sub">{d.rootCause ?? d.message}</span>
                </span>
                <span className="row-meta">{clock(time - d.createdAt)}</span>
              </button>
            </li>
          ))}
          {!shown.length && <li className="muted small">No defects. 🎉</li>}
        </ul>
      </Section>
    </>
  );
}

// ------------------------------------------------------------------ Infra
function InfraDetail() {
  const envs = useSim((s) => s.envs);
  const select = useSim((s) => s.select);
  const toggle = useSim((s) => s.toggleEnv);
  const groups: [string, typeof envs][] = [
    ['Browsers', envs.filter((e) => e.kind === 'browser')],
    ['External services', envs.filter((e) => e.kind === 'service')],
    ['Databases & containers', envs.filter((e) => e.kind === 'database' || e.kind === 'container')],
  ];
  return (
    <>
      <Stats
        items={[
          ['Environments', envs.length],
          ['Available', envs.filter((e) => e.available).length, 'good'],
          ['Down', envs.filter((e) => !e.available).length, envs.some((e) => !e.available) ? 'bad' : ''],
        ]}
      />
      {groups.map(([title, list]) =>
        list.length ? (
          <Section key={title} title={title}>
            <ul className="list">
              {list.map((e) => (
                <li key={e.id} className="row-split">
                  <button className="row-btn" onClick={() => select('infra', { type: 'env', id: e.id })}>
                    <span className={`status-dot inline ${e.available ? 'good' : 'bad'}`} />
                    <span className="row-name">
                      {e.name}
                      <span className="row-sub">
                        {e.kind === 'service' ? `${Math.round(e.latencyMs)}ms · ` : ''}
                        {e.uses} uses
                      </span>
                    </span>
                  </button>
                  <button className={`btn small ${e.available ? 'danger' : ''}`} onClick={() => toggle(e.id)}>
                    {e.available ? 'Take down' : 'Restore'}
                  </button>
                </li>
              ))}
            </ul>
          </Section>
        ) : null,
      )}
      <Section title="Supporting code">
        <ul className="plain small mono">
          {inventory.infra.apiFacades.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      </Section>
    </>
  );
}

// ------------------------------------------------------------------ item details
function ItemDetail() {
  const item = useSim((s) => s.selectedItem)!;
  switch (item.type) {
    case 'test':
      return <TestDetail id={item.id} />;
    case 'worker':
      return <WorkerDetail id={item.id} />;
    case 'agent':
      return <AgentDetail id={item.id} />;
    case 'defect':
      return <DefectDetail id={item.id} />;
    case 'run':
      return <RunDetail id={item.id} />;
    case 'env':
      return <EnvDetail id={item.id} />;
  }
}

function TestDetail({ id }: { id: string }) {
  const t = useSim((s) => s.tests.find((x) => x.id === id));
  const defect = useSim((s) => s.defects.filter((d) => d.testId === id).slice(-1)[0]);
  const run = useSim((s) => s.runSingleTest);
  const select = useSim((s) => s.select);
  if (!t) return <p className="muted">Test not found.</p>;
  return (
    <>
      <h3 className="item-title">
        {t.generated && <span className="badge ai">AI generated</span>} {t.title}
      </h3>
      {t.describe && <p className="muted">{t.describe}</p>}
      <Stats
        items={[
          ['Status', t.running ? 'running' : t.lastStatus, t.running ? 'live' : t.lastStatus === 'passed' ? 'good' : t.lastStatus === 'flaky' ? 'warn' : t.lastStatus === 'never' ? '' : 'bad'],
          ['Last duration', secs(t.lastDurationMs)],
          ['Live runs', `${t.runs} (${t.failed} failed)`],
          ['Allure history', `${t.historicalRuns} runs`],
          ['Flakiness', pct(t.flakiness)],
          ['Flaky passes', t.flakyRuns],
        ]}
      />
      <Section title="Recent results">
        <StatusChips statuses={t.recent} />
      </Section>
      <Section title="Source">
        <div className="kv">
          <span>File</span>
          <b className="mono">
            {t.file}:{t.line}
          </b>
        </div>
        <div className="kv">
          <span>Project</span>
          <b>{projectLabel(t.project)}</b>
        </div>
        <div className="kv">
          <span>Depends on</span>
          <b>{t.dependency.replace(/^\w+:/, '')}</b>
        </div>
        {t.tags.length > 0 && (
          <div className="tags">
            {t.tags.map((g) => (
              <span key={g} className="tag-pill">
                {g}
              </span>
            ))}
          </div>
        )}
      </Section>
      {t.lastMessage && (
        <Section title="Last message">
          <pre className="error">{t.lastMessage}</pre>
        </Section>
      )}
      {defect && (
        <Section title="Linked defect">
          <button className="row-btn" onClick={() => select('defects', { type: 'defect', id: defect.id })}>
            <span className="pill" style={{ background: DEFECT_COLORS[defect.status] }}>
              {defect.status}
            </span>
            <span className="row-name">
              DEF-{defect.id}
              <span className="row-sub">{defect.rootCause ?? defect.message}</span>
            </span>
          </button>
        </Section>
      )}
      <button className="btn primary block" onClick={() => run(t.id)} disabled={t.running}>
        {t.running ? 'Running…' : 'Run this test now'}
      </button>
    </>
  );
}

function WorkerDetail({ id }: { id: number }) {
  const w = useSim((s) => s.workers[id]);
  const t = useSim((s) => s.tests.find((x) => x.id === s.workers[id]?.testId));
  const select = useSim((s) => s.select);
  if (!w) return <p className="muted">Worker removed.</p>;
  return (
    <>
      <h3 className="item-title mono">{w.name}</h3>
      <Stats
        items={[
          ['Status', w.status, w.status === 'busy' ? 'live' : ''],
          ['Environment', w.env ?? '—'],
          ['Executed', w.executed],
          ['Failures', w.failures, w.failures ? 'bad' : ''],
          ['Last outcome', w.lastOutcome ?? '—'],
          ['Pipeline', w.runId ? `#${w.runId}` : w.status === 'busy' ? 'ad-hoc' : '—'],
        ]}
      />
      {t && (
        <Section title="Currently executing">
          <button className="row-btn" onClick={() => select(t.category, { type: 'test', id: t.id })}>
            {dot('running')}
            <span className="row-name">
              {t.title}
              <span className="row-sub mono">{t.file}</span>
            </span>
          </button>
          <div className="progress">
            <span style={{ width: pct(Math.min(1, w.elapsed / Math.max(0.01, w.duration))) }} />
          </div>
        </Section>
      )}
    </>
  );
}

function AgentDetail({ id }: { id: string }) {
  const a = useSim((s) => s.agents.find((x) => x.id === id));
  const events = useSim((s) => s.events);
  if (!a) return null;
  const mine = events.filter((e) => e.text.startsWith(a.name)).slice(0, 8);
  return (
    <>
      <h3 className="item-title" style={{ color: a.color }}>
        {a.name}
      </h3>
      <p className="muted">
        {
          {
            investigator: 'Triages failures: reads traces, error messages and history to determine root cause.',
            maintainer: 'Heals tests: updates locators, waits and baselines, then hands back for verification.',
            generator: 'Generates new tests for uncovered page objects to raise coverage.',
            analyst: 'Analyzes run results and trends; flags flaky and degrading tests.',
          }[a.role]
        }
      </p>
      <Stats
        items={[
          ['Role', a.role],
          ['Status', a.status, a.status !== 'idle' ? 'ai' : ''],
          ['Location', DISTRICTS[a.status === 'travelling' ? a.to : a.location].short],
          ['Tasks completed', a.completed],
        ]}
      />
      {a.task && (
        <Section title="Current task">
          <p>{a.task}</p>
          {a.status === 'working' && (
            <div className="progress">
              <span style={{ width: pct(Math.min(1, a.workElapsed / Math.max(0.01, a.workDuration))) }} />
            </div>
          )}
        </Section>
      )}
      <Section title="Activity log">
        <ul className="plain small">
          {mine.map((e) => (
            <li key={e.id}>
              <span className="mono muted">{clock(e.t)}</span> {e.text}
            </li>
          ))}
          {!mine.length && <li className="muted">No activity yet.</li>}
        </ul>
      </Section>
    </>
  );
}

function DefectDetail({ id }: { id: number }) {
  const d = useSim((s) => s.defects.find((x) => x.id === id));
  const agent = useSim((s) => s.agents.find((a) => a.id === d?.agentId));
  const select = useSim((s) => s.select);
  if (!d) return <p className="muted">Defect archived.</p>;
  const steps: DefectStatus[] = ['new', 'investigating', 'diagnosed', 'fixing', 'resolved'];
  const idx = steps.indexOf(d.status);
  return (
    <>
      <h3 className="item-title">
        DEF-{d.id} · {d.title}
      </h3>
      <ol className="timeline">
        {steps.map((st, i) => (
          <li key={st} className={i < idx ? 'done' : i === idx ? 'active' : ''} style={{ ['--c' as string]: DEFECT_COLORS[st] }}>
            {st}
          </li>
        ))}
      </ol>
      <Stats
        items={[
          ['Kind', d.kind, d.kind === 'flaky' ? 'warn' : d.kind === 'environment' ? '' : 'bad'],
          ['District', DISTRICTS[d.category].short],
          ['Assigned', agent?.name ?? '—', agent ? 'ai' : ''],
          ['Opened', clock(d.createdAt)],
        ]}
      />
      <Section title="Failure">
        <pre className="error">{d.message}</pre>
      </Section>
      <Section title="Root cause">
        <p>{d.rootCause ?? <span className="muted">Pending investigation…</span>}</p>
      </Section>
      <button className="btn block" onClick={() => select(d.category, { type: 'test', id: d.testId })}>
        Open failing test
      </button>
    </>
  );
}

function RunDetail({ id }: { id: number }) {
  const r = useSim((s) => s.runs.find((x) => x.id === id));
  if (!r) return <p className="muted">Run archived.</p>;
  return (
    <>
      <h3 className="item-title">
        Pipeline #{r.id} <span className={`pill ${r.status}`}>{r.status}</span>
      </h3>
      <Stats
        items={[
          ['Trigger', r.trigger],
          ['Branch', r.branch],
          ['Stage', pipelineStages[r.stage]],
          ['Tests', `${r.executed}/${r.total || '—'}`],
          ['Passed', r.passed, 'good'],
          ['Flaky', r.flaky, r.flaky ? 'warn' : ''],
          ['Failed', r.failed, r.failed ? 'bad' : ''],
          ['Duration', r.startedAt !== null ? `${((r.finishedAt ?? useSim.getState().time) - r.startedAt).toFixed(0)}s` : '—'],
        ]}
      />
      <Section title="By district">
        {CATEGORIES.map((c) => (
          <div key={c} className="kv">
            <span>{DISTRICTS[c].name}</span>
            <b>
              <span className="good">{r.byCategory[c].passed}</span> / <span className="bad">{r.byCategory[c].failed}</span>
            </b>
          </div>
        ))}
      </Section>
      {r.failedStage !== null && <pre className="error">Failed at step "{pipelineSteps[r.failedStage]}"</pre>}
    </>
  );
}

function EnvDetail({ id }: { id: string }) {
  const e = useSim((s) => s.envs.find((x) => x.id === id));
  const dependents = useSim((s) => s.tests.filter((t) => t.dependency === id).length);
  const time = useSim((s) => s.time);
  const toggle = useSim((s) => s.toggleEnv);
  if (!e) return null;
  return (
    <>
      <h3 className="item-title">{e.name}</h3>
      <p className="muted">{e.detail}</p>
      <Stats
        items={[
          ['Kind', e.kind],
          ['Status', e.available ? 'available' : 'down', e.available ? 'good' : 'bad'],
          ['Latency', e.kind === 'service' ? `${Math.round(e.latencyMs)}ms` : '—'],
          ['Uses', e.uses],
          ['Dependent tests', e.kind === 'browser' ? 'UI / E2E / INT' : dependents],
          ['Recovers in', e.outageUntil && e.outageUntil < 9000 + time ? `${Math.max(0, e.outageUntil - time).toFixed(0)}s` : e.available ? '—' : 'manual'],
        ]}
      />
      <button className={`btn block ${e.available ? 'danger' : 'primary'}`} onClick={() => toggle(e.id)}>
        {e.available ? 'Simulate outage' : 'Restore environment'}
      </button>
    </>
  );
}
