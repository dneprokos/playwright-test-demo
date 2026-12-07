import type { HistoryPoint } from '../data/types';
import { pct } from './format';

/** Pass-rate history as bars; Allure-imported points are hatched/dimmer than live runs. */
export function HistoryBars({ points, height = 70 }: { points: HistoryPoint[]; height?: number }) {
  const data = points.slice(-30);
  if (!data.length) return <div className="empty">No executions yet</div>;
  const w = 100 / data.length;
  return (
    <div className="chart">
      <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" role="img" aria-label="Pass rate per execution">
        {[0.5, 0.8, 1].map((g) => (
          <line key={g} x1={0} x2={100} y1={height - g * (height - 4)} y2={height - g * (height - 4)} className="grid" />
        ))}
        {data.map((p, i) => {
          const h = Math.max(1.5, p.passRate * (height - 4));
          const tone = p.passRate >= 0.95 ? 'good' : p.passRate >= 0.8 ? 'warn' : 'bad';
          return (
            <rect key={i} x={i * w + w * 0.15} y={height - h} width={w * 0.7} height={h} rx={0.6} className={`bar ${tone} ${p.source}`}>
              <title>
                {p.label} ({p.source === 'allure' ? 'Allure history' : 'live run'}): {pct(p.passRate)} — {p.passed} passed, {p.failed} failed
                {p.flaky ? `, ${p.flaky} flaky` : ''}
              </title>
            </rect>
          );
        })}
      </svg>
      <div className="chart-axis">
        <span>{data[0].label}</span>
        <span>{data[data.length - 1].label}</span>
      </div>
    </div>
  );
}

export function Sparkline({ values, height = 28, max }: { values: number[]; height?: number; max?: number }) {
  if (values.length < 2) return <div className="empty small">Not enough data</div>;
  const m = max ?? Math.max(...values, 0.0001);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${height - (v / m) * (height - 3) - 1.5}`).join(' ');
  return (
    <svg className="spark" viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden>
      <polyline points={pts} fill="none" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function StackBar({ parts }: { parts: { value: number; tone: string; label: string }[] }) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  return (
    <div className="stackbar" role="img" aria-label={parts.map((p) => `${p.label}: ${p.value}`).join(', ')}>
      {parts.map((p) =>
        p.value ? <span key={p.label} className={p.tone} style={{ width: `${(p.value / total) * 100}%` }} title={`${p.label}: ${p.value}`} /> : null,
      )}
    </div>
  );
}

export function StatusChips({ statuses }: { statuses: string[] }) {
  return (
    <div className="chips">
      {statuses.map((s, i) => (
        <span key={i} className={`chip ${s}`} title={s} />
      ))}
      {!statuses.length && <span className="muted">no runs</span>}
    </div>
  );
}
