import { testStageIndex, pipelineStages } from '../data/inventory';
import type { Category, DistrictId } from '../data/types';
import { categoryStats, coverageOf, healthOf, passRateOf, throughputPerMin, useSim, type SimState } from '../sim/store';
import { DISTRICTS } from '../world/layout';
import { pct } from './format';

type Row = [string, string, string?];

function useRows(id: DistrictId): Row[] {
  // serialize so the tooltip only re-renders when a displayed value changes
  const json = useSim((s) => JSON.stringify(compute(id, s)));
  return JSON.parse(json) as Row[];
}

function compute(id: DistrictId, s: SimState): Row[] {
  {
    switch (id) {
      case 'hq': {
        const last = [...s.runs].reverse().find((r) => r.finishedAt !== null);
        return [
          ['Automated tests', String(s.tests.length)],
          ['Page-object coverage', pct(coverageOf(s.coveredPages).ratio)],
          ['Framework health', `${healthOf(s)}`, healthOf(s) >= 80 ? 'good' : healthOf(s) >= 60 ? 'warn' : 'bad'],
          ['Last execution', last ? `#${last.id} ${last.status}` : 'none yet', last ? (last.status === 'success' ? 'good' : 'bad') : undefined],
          ['Activity', `${throughputPerMin(s.executionStamps, s.time).toFixed(0)} tests/min`],
        ];
      }
      case 'ui':
      case 'api':
      case 'integration':
      case 'e2e': {
        const c = categoryStats(s.tests, id as Category);
        return [
          ['Tests', String(c.total)],
          ['Passed / Failed / Flaky', `${c.passed} / ${c.failed} / ${c.flaky}`, c.failed ? 'bad' : 'good'],
          ['Pass rate', c.total - c.never ? pct(c.passRate) : '—'],
          ['Avg duration', c.avgMs ? `${(c.avgMs / 1000).toFixed(1)}s` : '—'],
          ['Running now', String(c.running)],
        ];
      }
      case 'cicd': {
        const running = s.runs.filter((r) => r.status === 'running');
        const queued = s.runs.filter((r) => r.status === 'queued').length;
        const done = s.runs.filter((r) => r.finishedAt !== null);
        const r = running[0];
        return [
          ['Running / queued', `${running.length} / ${queued}`],
          ['Current stage', r ? `#${r.id} ${pipelineStages[r.stage]}` : 'idle'],
          ['Progress', r ? (r.stage === testStageIndex ? `${r.executed}/${r.total} tests` : `step ${r.stage + 1}/${pipelineStages.length}`) : '—'],
          ['Succeeded', String(done.filter((x) => x.status === 'success').length), 'good'],
          ['Failed', String(done.filter((x) => x.status === 'failed').length), 'bad'],
        ];
      }
      case 'exec': {
        const busy = s.workers.filter((w) => w.status === 'busy').length;
        return [
          ['Active workers', `${busy} / ${s.workers.length}`],
          ['Queued tests', String(s.queue.length)],
          ['Environments up', `${s.envs.filter((e) => e.available).length} / ${s.envs.length}`],
          ['Throughput', `${throughputPerMin(s.executionStamps, s.time).toFixed(0)} tests/min`],
        ];
      }
      case 'reporting': {
        const pr = passRateOf(s.tests);
        const flaky = s.tests.filter((t) => t.recent.slice(-6).includes('flaky')).length;
        return [
          ['Pass rate', pct(pr), pr > 0.9 ? 'good' : 'warn'],
          ['Failure rate', pct(1 - pr)],
          ['Flaky tests', String(flaky), flaky ? 'warn' : 'good'],
          ['History points', String(s.history.length)],
        ];
      }
      case 'ai': {
        const active = s.agents.filter((a) => a.status !== 'idle').length;
        return [
          ['Agents active', `${active} / ${s.agents.length}`],
          ['Tests generated', String(s.generatedCount)],
          ['Defects diagnosed', String(s.diagnosed)],
          ['Self-heals applied', String(s.fixesApplied)],
        ];
      }
      case 'defects': {
        const open = s.defects.filter((d) => d.status !== 'resolved');
        return [
          ['Open defects', String(open.length), open.length ? 'bad' : 'good'],
          ['Investigating', String(open.filter((d) => d.status === 'investigating').length)],
          ['Diagnosed / fixing', String(open.filter((d) => d.status === 'diagnosed' || d.status === 'fixing').length)],
          ['Resolved', String(s.defects.filter((d) => d.status === 'resolved').length), 'good'],
        ];
      }
      case 'infra': {
        const down = s.envs.filter((e) => !e.available);
        return [
          ['Environments', String(s.envs.length)],
          ['Available', String(s.envs.length - down.length), down.length ? 'warn' : 'good'],
          ['Outages', down.length ? down.map((e) => e.name).join(', ') : 'none', down.length ? 'bad' : undefined],
        ];
      }
    }
  }
}

export function DistrictTooltip({ id }: { id: DistrictId }) {
  const rows = useRows(id);
  const meta = DISTRICTS[id];
  return (
    <div className="tooltip" style={{ ['--accent' as string]: meta.accent }}>
      <div className="tooltip-title">{meta.name}</div>
      {rows.map(([k, v, tone]) => (
        <div className="tooltip-row" key={k}>
          <span>{k}</span>
          <b className={tone}>{v}</b>
        </div>
      ))}
      <div className="tooltip-hint">Click to inspect</div>
    </div>
  );
}
