import { describe, expect, it } from 'vitest';
import { addMonths, byDate, countInMonth, monthGrid, monthTitle } from './calendar.js';

describe('monthGrid (Monday first)', () => {
  it('November 2026 matches the mockup: Oct 26 → Dec 6, 6 weeks', () => {
    const g = monthGrid(2026, 10);
    expect(g).toHaveLength(6);
    expect(g[0][0]).toEqual({ iso: '2026-10-26', day: 26, inMonth: false });
    expect(g[0][6]).toEqual({ iso: '2026-11-01', day: 1, inMonth: true }); // Nov 1 2026 is a Sunday
    expect(g[5][6]).toEqual({ iso: '2026-12-06', day: 6, inMonth: false });
  });
  it('every row starts on a Monday', () => {
    for (const row of monthGrid(2026, 11)) {
      const [y, m, d] = row[0].iso.split('-').map(Number);
      expect(new Date(y, m - 1, d).getDay()).toBe(1);
    }
  });
  it('February 2027 starts on Monday and fits in 4 weeks', () => {
    const g = monthGrid(2027, 1);
    expect(g).toHaveLength(4);
    expect(g[0][0].iso).toBe('2027-02-01');
    expect(g[3][6].iso).toBe('2027-02-28');
  });
});

describe('helpers', () => {
  it('addMonths crosses years', () => {
    expect(addMonths({ year: 2026, month: 11 }, 1)).toEqual({ year: 2027, month: 0 });
    expect(addMonths({ year: 2027, month: 0 }, -1)).toEqual({ year: 2026, month: 11 });
  });
  it('monthTitle', () => {
    expect(monthTitle({ year: 2026, month: 10 })).toBe('November 2026');
  });
  it('counts sessions in a month, two on one day count twice', () => {
    const s = [{ date: '2026-11-30' }, { date: '2026-12-02' }, { date: '2026-12-02' }, { date: '2027-12-02' }];
    expect(countInMonth(s, { year: 2026, month: 11 })).toBe(2); // both Dec 2 sessions; not Nov 30, not 2027
    expect(countInMonth(s, { year: 2026, month: 10 })).toBe(1);
  });
  it('groups by date', () => {
    const m = byDate([{ date: 'a', n: 1 }, { date: 'b', n: 2 }, { date: 'a', n: 3 }]);
    expect(m.get('a').map((x) => x.n)).toEqual([1, 3]);
  });
});
