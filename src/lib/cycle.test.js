import { describe, expect, it } from 'vitest';
import { compareSessions, toISODate } from './cycle.js';

const s = (date, createdAt) => ({ date, createdAt });

describe('compareSessions', () => {
  it('orders by date, not by when it was saved', () => {
    const list = [s('2026-12-05', '2026-12-05T09:00:00Z'), s('2026-12-01', '2026-12-06T09:00:00Z')];
    expect(list.sort(compareSessions).map((x) => x.date)).toEqual(['2026-12-01', '2026-12-05']);
  });
  it('two sessions on one date: earlier save first', () => {
    const list = [s('2026-12-04', '2026-12-04T19:00:00Z'), s('2026-12-04', '2026-12-04T08:00:00Z')];
    expect(list.sort(compareSessions).map((x) => x.createdAt)).toEqual(['2026-12-04T08:00:00Z', '2026-12-04T19:00:00Z']);
  });
});

describe('toISODate', () => {
  it('uses the local date', () => {
    expect(toISODate(new Date(2026, 11, 4, 23, 30))).toBe('2026-12-04');
  });
});
