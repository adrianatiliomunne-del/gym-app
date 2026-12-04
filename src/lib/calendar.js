// Month grid for the Calendar tab (SPEC §4.4). Weeks run Monday → Sunday (hard rule 6).
import { toISODate } from './cycle.js';

/**
 * Weeks covering a month, Monday first. month is 0-based (0 = January).
 * Each day: { iso: 'YYYY-MM-DD', day: number, inMonth: boolean }.
 * Only as many weeks as the month needs (4, 5 or 6).
 */
export function monthGrid(year, month) {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7; // Mon=0 … Sun=6
  const start = new Date(year, month, 1 - offset);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const weeks = Math.ceil((offset + daysInMonth) / 7);
  const grid = [];
  for (let w = 0; w < weeks; w++) {
    const row = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + d);
      row.push({ iso: toISODate(date), day: date.getDate(), inMonth: date.getMonth() === month });
    }
    grid.push(row);
  }
  return grid;
}

/** Shift a {year, month} by n months. */
export function addMonths({ year, month }, n) {
  const d = new Date(year, month + n, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

export const monthTitle = ({ year, month }) =>
  new Date(year, month, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

/** Map 'YYYY-MM-DD' → sessions on that day (in the order given). */
export function byDate(items, getDate = (x) => x.date) {
  const m = new Map();
  for (const x of items) {
    const k = getDate(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
}

/** Sessions in a month = "N sessions" in the header. A day counts once per session, not once per day. */
export function countInMonth(sessions, { year, month }) {
  const prefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
  return sessions.filter((s) => s.date.startsWith(prefix)).length;
}
