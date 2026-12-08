import { niceTicks } from '../lib/progress.js';
import { formatWeight } from '../lib/units.js';

const W = 350;
const H = 226;
const LEFT = 44;
const RIGHT = 340;
const TOP = 30;
const BOTTOM = 190;
const ORANGE = 'var(--accent)';
const INK = 'var(--ink)';

const shortDate = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

/**
 * Two lines on one kg axis (design/Progress.dc.html): Est. 1RM (accent colour) and top set weight (black).
 * X is spaced by session, not by calendar time. Carried-forward swap-day points are hollow.
 */
export default function ProgressChart({ series, name }) {
  const values = series.flatMap((p) => [p.e1rm, p.top]);
  const ticks = niceTicks(Math.min(...values), Math.max(...values), 6);
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const y = (v) => BOTTOM - ((v - lo) / (hi - lo)) * (BOTTOM - TOP);
  const n = series.length;
  const pad = 6;
  const x = (i) => (n === 1 ? (LEFT + RIGHT) / 2 : LEFT + pad + (i * (RIGHT - LEFT - 2 * pad)) / (n - 1));
  const r = n > 24 ? 3 : n > 12 ? 4.5 : 6;
  const labelEvery = Math.max(1, Math.ceil(n / 5)); // at most ~5 date labels

  const line = (key) => series.map((p, i) => `${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(' ');
  const first = series.find((p) => !p.carried);
  const last = [...series].reverse().find((p) => !p.carried);
  const aria = first && last
    ? `${name}: Est. 1RM from ${formatWeight(first.e1rm)} to ${formatWeight(last.e1rm)} kg, top set weight from ${formatWeight(first.top)} to ${formatWeight(last.top)} kg over ${series.filter((p) => !p.carried).length} sessions`
    : name;

  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={aria}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={LEFT} y1={y(t)} x2={RIGHT} y2={y(t)} stroke="var(--hairline)" strokeWidth="1" />
          <text x={LEFT - 10} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--ink-2)">{formatWeight(t)}</text>
        </g>
      ))}

      {[['top', INK], ['e1rm', ORANGE]].map(([key, color]) => (
        <g key={key}>
          {n > 1 && (
            <polyline className="chart-line" pathLength="1" points={line(key)} fill="none" stroke={color} strokeWidth="3"
              strokeLinejoin="round" strokeLinecap="round" />
          )}
          {series.map((p, i) => (
            <circle key={i} className="chart-point" style={{ '--i': i }} cx={x(i)} cy={y(p[key])} r={r}
              fill={p.carried ? 'var(--bg)' : color} stroke={color} strokeWidth="2.5" />
          ))}
        </g>
      ))}

      {series.map((p, i) => (i % labelEvery === 0 || i === n - 1) && (n - 1 - i >= labelEvery || i === n - 1) ? (
        <text key={i} x={x(i)} y={214} textAnchor="middle" fontSize="11" fill="var(--ink-2)">{shortDate(p.session.date)}</text>
      ) : null)}
    </svg>
  );
}
