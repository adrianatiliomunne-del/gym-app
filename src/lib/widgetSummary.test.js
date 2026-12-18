import { describe, expect, it } from 'vitest';
import { buildWidgetSummary } from './widgetSummary.js';

const exercises = [
  { id: 'press', name: 'Incline DB press', perSide: false },
  { id: 'leg', name: 'Single leg extension', perSide: true },
  { id: 'curl', name: 'Preacher curl', perSide: false },
];
const routines = [{ id: 'upper-1', name: 'Upper 1', label: 'U1' }];
const now = new Date(2026, 11, 18, 18, 33); // local time
const set = (exerciseId, weightKg, reps) => ({ exerciseId, weightKg, reps });
const workout = (date, sets, type = 'cycle') => ({
  session: { id: date + type, date, type, routineId: type === 'extra' ? null : 'upper-1', startedAt: 'private' }, sets, swaps: [{ id: 'x' }],
});
const build = (history) => buildWidgetSummary(history, exercises, routines, now);

describe('buildWidgetSummary', () => {
  it('normal: dates oldest first, last session with top sets in the order logged, and nothing else', () => {
    expect(build([
      workout('2026-12-16', [set('leg', 40, 10), set('leg', 45, 8), set('press', 30, 8), set('press', 28, 10)]),
      workout('2026-12-14', [set('press', 99, 1)]),
    ])).toEqual({
      schema: 1,
      updatedAt: now.toISOString(),
      trainedDates: ['2026-12-14', '2026-12-16'],
      lastSession: {
        date: '2026-12-16', name: 'Upper 1', label: 'U1',
        topSets: [
          { exercise: 'Single leg extension', weightKg: 45, reps: 8, perSide: true },
          { exercise: 'Incline DB press', weightKg: 30, reps: 8, perSide: false },
        ],
      },
    });
  });

  it('empty', () => {
    expect(build([])).toMatchObject({ trainedDates: [], lastSession: null });
  });

  it('extra workout', () => {
    expect(build([workout('2026-12-16', [set('press', 30, 8)], 'extra')]).lastSession).toMatchObject({ name: 'Extra', label: 'EX' });
  });

  it('two sessions on one day: one date, and the newest is the last session', () => {
    const s = build([workout('2026-12-16', [set('curl', 20, 8)], 'extra'), workout('2026-12-16', [set('press', 30, 8)])]);
    expect(s.trainedDates).toEqual(['2026-12-16']);
    expect(s.lastSession.label).toBe('EX');
  });

  it('tied weight: more reps wins, whichever came first', () => {
    for (const reps of [[6, 9], [9, 6]]) {
      expect(build([workout('2026-12-16', reps.map((r) => set('press', 30, r)))]).lastSession.topSets[0].reps).toBe(9);
    }
  });

  it('compares exact weights but sends 1 decimal (80 lb = 36.3 kg)', () => {
    const s = build([workout('2026-12-16', [set('curl', 36.2873896, 6), set('curl', 36.28, 12)])]);
    expect(s.lastSession.topSets[0]).toMatchObject({ weightKg: 36.3, reps: 6 });
  });

  it('120-day cutoff (Aug 20 is exactly 120 days before Dec 18); an older last session still shows', () => {
    const one = [set('press', 30, 8)];
    expect(build([workout('2026-08-20', one), workout('2026-08-19', one)]).trainedDates).toEqual(['2026-08-20']);
    const old = build([workout('2026-08-19', one)]);
    expect(old.trainedDates).toEqual([]);
    expect(old.lastSession.date).toBe('2026-08-19');
  });
});
