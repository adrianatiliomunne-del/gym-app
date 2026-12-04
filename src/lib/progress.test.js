import { describe, expect, it } from 'vitest';
import { buildSeries, niceTicks, summarize } from './progress.js';

const ses = (id, date) => ({ id, date, createdAt: `${date}T10:00:00Z` });
const h = (id, date, sets) => ({ session: ses(id, date), sets: sets.map(([w, r]) => ({ weightKg: w, reps: r })) });

// Incline DB press over four sessions; the Nov 10 session swapped it out.
const history = [
  h('a', '2026-10-20', [[36, 6], [34, 7]]), // e1RM: 36×1.2 = 43.2; 34×1.2333 = 41.93 → 43.2, top 36
  h('b', '2026-11-03', [[38, 6], [36, 6]]), // 38×1.2 = 45.6, top 38
  h('d', '2026-11-18', [[40, 5], [38, 6]]), // 40×1.1667 = 46.67, top 40
];
const swapDay = ses('c', '2026-11-10');

describe('buildSeries', () => {
  it('one point per session with Epley best set and top weight', () => {
    const s = buildSeries(history);
    expect(s.map((p) => p.session.date)).toEqual(['2026-10-20', '2026-11-03', '2026-11-18']);
    expect(s[0].e1rm).toBeCloseTo(43.2, 6);
    expect(s[2].e1rm).toBeCloseTo(46.6667, 4);
    expect(s.map((p) => p.top)).toEqual([36, 38, 40]);
  });

  it('a swap day gets a hollow point carrying the previous session (hard rule 3)', () => {
    const s = buildSeries(history, [swapDay]);
    expect(s.map((p) => [p.session.date, p.carried])).toEqual([
      ['2026-10-20', false], ['2026-11-03', false], ['2026-11-10', true], ['2026-11-18', false],
    ]);
    expect(s[2].e1rm).toBeCloseTo(45.6, 6); // = Nov 3
    expect(s[2].top).toBe(38);
  });

  it('a swap before any real session has nothing to carry → no point', () => {
    const s = buildSeries(history, [ses('z', '2026-10-01')]);
    expect(s).toHaveLength(3);
  });

  it('a session with real sets is never also a carried point', () => {
    const s = buildSeries(history, [history[1].session]);
    expect(s.filter((p) => p.carried)).toHaveLength(0);
  });
});

describe('summarize', () => {
  it('latest values and change since the first session, carried points ignored', () => {
    const sum = summarize(buildSeries(history, [swapDay]));
    expect(sum.sessions).toBe(3);
    expect(sum.firstDate).toBe('2026-10-20');
    expect(sum.latest.top).toBe(40);
    expect(sum.change.top).toBe(4); // 40 − 36
    expect(sum.change.e1rm).toBeCloseTo(3.4667, 4); // 46.667 − 43.2
  });
  it('a carried point as the latest does not become "latest"', () => {
    const sum = summarize(buildSeries(history, [ses('y', '2026-11-25')]));
    expect(sum.latest.date).toBe('2026-11-18');
  });
  it('null with no sessions', () => {
    expect(summarize([])).toBeNull();
  });
});

describe('niceTicks', () => {
  it('mockup range 34–48 in steps of 2', () => {
    expect(niceTicks(34, 48, 7)).toEqual([34, 36, 38, 40, 42, 44, 46, 48]);
  });
  it('covers the data range', () => {
    const t = niceTicks(43.2, 46.67);
    expect(t[0]).toBeLessThanOrEqual(43.2);
    expect(t[t.length - 1]).toBeGreaterThanOrEqual(46.67);
  });
  it('a single value still gets a range', () => {
    expect(niceTicks(40, 40).length).toBeGreaterThan(1);
  });
});
