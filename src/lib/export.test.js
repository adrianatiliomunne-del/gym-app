import { describe, expect, it } from 'vitest';
import writeXlsxFile from 'write-excel-file/universal';
import { buildWorkbook } from './export.js';

const exercises = new Map([
  ['incline-db-press', { id: 'incline-db-press', name: 'Incline DB press' }],
  ['preacher-curl', { id: 'preacher-curl', name: 'Preacher curl' }],
  ['t-bar', { id: 't-bar', name: 'T-bar' }],
  ['chest-press', { id: 'chest-press', name: 'Chest press' }],
]);
const routines = new Map([['upper-1', { id: 'upper-1', name: 'Upper 1' }], ['upper-2', { id: 'upper-2', name: 'Upper 2' }]]);
const s = (exerciseId, setNumber, weightKg, reps, enteredValue = weightKg, enteredUnit = 'kg') =>
  ({ exerciseId, setNumber, weightKg, reps, enteredValue, enteredUnit });

// getWorkoutHistory gives newest first; the sheet must come out oldest first.
const history = [
  {
    session: { id: 'b', date: '2026-12-04', createdAt: '2026-12-04T18:00:00Z', routineId: 'upper-1', type: 'cycle' },
    sets: [s('incline-db-press', 1, 40, 5), s('incline-db-press', 2, 38, 6), s('chest-press', 1, 90, 8)],
    swaps: [{ originalExerciseId: 't-bar', substituteExerciseId: 'chest-press' }],
  },
  {
    session: { id: 'a', date: '2026-11-28', createdAt: '2026-11-28T18:00:00Z', routineId: 'upper-2', type: 'cycle' },
    sets: [s('preacher-curl', 1, 36.2873896, 10, 80, 'lb'), s('incline-db-press', 1, 37.5, 6)],
    swaps: [],
  },
];

describe('Excel export', () => {
  const [sets, progress] = buildWorkbook(history, exercises, routines);
  const plain = (row) => row.map((c) => (c && typeof c === 'object' && 'value' in c ? c.value : c));

  it('Sets sheet: every saved set, oldest first, kg at full precision plus what was typed', () => {
    expect(sets.sheet).toBe('Sets');
    expect(sets.data).toHaveLength(1 + 5);
    const first = plain(sets.data[1]);
    expect(first[0].toISOString().slice(0, 10)).toBe('2026-11-28');
    expect(first.slice(1)).toEqual(['Upper 2', 'Preacher curl', 1, 36.2873896, 10, '80 lb', null]);
    expect(plain(sets.data[5]).slice(1)).toEqual(['Upper 1', 'Chest press', 1, 90, 8, '90 kg', 'T-bar']);
  });

  it('Progress sheet: one row per exercise per session with top set and Est. 1RM', () => {
    const rows = progress.data.slice(1).map(plain).map(([ex, d, w, top, e1rm]) =>
      [ex, d.toISOString().slice(0, 10), w, top, Math.round(e1rm * 100) / 100]);
    expect(rows).toEqual([
      ['Chest press', '2026-12-04', 'Upper 1', 90, 114],                   // 90 × (1 + 8/30) = 114
      ['Incline DB press', '2026-11-28', 'Upper 2', 37.5, 45],             // 37.5 × 1.2 = 45
      ['Incline DB press', '2026-12-04', 'Upper 1', 40, 46.67],            // best of 40×5 = 46.67, 38×6 = 45.6
      ['Preacher curl', '2026-11-28', 'Upper 2', 36.2873896, 48.38],       // 36.287 × 1.3333 = 48.38
    ]);
  });

  it('extra workouts are named "Extra workout"', () => {
    const [x] = buildWorkbook([{ session: { id: 'x', date: '2026-12-02', type: 'extra', routineId: null }, sets: [s('t-bar', 1, 60, 8)], swaps: [] }], exercises, routines);
    expect(plain(x.data[1])[1]).toBe('Extra workout');
  });

  it('writes a real .xlsx file (zip) with both sheets', async () => {
    const blob = await writeXlsxFile([sets, progress]).toBlob();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(bytes.length).toBeGreaterThan(1000);
    expect([bytes[0], bytes[1]]).toEqual([0x50, 0x4b]); // "PK" = zip, which is what .xlsx is
  });
});
