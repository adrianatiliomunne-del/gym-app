// Progress chart data (SPEC §4.3 and §6).
import { compareSessions } from './cycle.js';
import { sessionE1RM, topSetWeight } from './formulas.js';

/**
 * One point per session, oldest first.
 *   history       [{session, sets}] — sessions with REAL sets of this exercise
 *   swappedOut    [session]         — sessions where this exercise was swapped for another
 * Swap days get a carried-forward point at the previous real session's values, so the line
 * has no gap. They are display-only (hard rule 3): never stored, never used in summarize().
 * A swap before any real session has nothing to carry, so it gets no point.
 */
export function buildSeries(history, swappedOut = []) {
  const realIds = new Set(history.map((h) => h.session.id));
  const events = [
    ...history.map((h) => ({ session: h.session, e1rm: sessionE1RM(h.sets), top: topSetWeight(h.sets), carried: false })),
    ...swappedOut.filter((s) => !realIds.has(s.id)).map((session) => ({ session, carried: true })),
  ].sort((a, b) => compareSessions(a.session, b.session));

  const out = [];
  let prev = null;
  for (const e of events) {
    if (!e.carried) {
      out.push(e);
      prev = e;
    } else if (prev) {
      out.push({ ...e, e1rm: prev.e1rm, top: prev.top });
    }
  }
  return out;
}

/** Latest values and change since the first session. Real points only. null if none. */
export function summarize(series) {
  const real = series.filter((p) => !p.carried);
  if (real.length === 0) return null;
  const first = real[0];
  const last = real[real.length - 1];
  return {
    sessions: real.length,
    firstDate: first.session.date,
    latest: { e1rm: last.e1rm, top: last.top, date: last.session.date },
    change: { e1rm: last.e1rm - first.e1rm, top: last.top - first.top },
  };
}

/**
 * Round axis ticks covering [min, max] with about `target` steps.
 * Steps are 0.5, 1, 2, 2.5, 5 × a power of ten, so labels read cleanly (34, 36, 38…).
 */
export function niceTicks(min, max, target = 6) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (min === max) { min -= 1; max += 1; }
  const raw = (max - min) / target;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? 10 * pow;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 1e6; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return ticks;
}
