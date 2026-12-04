// Turns saved workouts into spreadsheet rows (Excel download). Pure: no database, no browser.
// Real saved sets only — no ghost numbers, no carried-forward swap-day points (hard rules 2 and 3).
import { compareSessions } from './cycle.js';
import { sessionE1RM, topSetWeight } from './formulas.js';

const KG = '0.0'; // Excel number format: 1 decimal shown, full precision kept in the cell

/** 'YYYY-MM-DD' → Excel date cell (UTC midnight, so no time-zone shift). */
const dateCell = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return { value: new Date(Date.UTC(y, m - 1, d)), type: Date, format: 'yyyy-mm-dd' };
};
const header = (titles) => titles.map((value) => ({ value, fontWeight: 'bold' }));

/**
 * history: getWorkoutHistory() result ([{session, sets, swaps}], any order).
 * exercises / routines: Map id → record.
 * Returns the two sheets for write-excel-file: "Sets" (every set) and "Progress" (one row per
 * exercise per session: top set and Est. 1RM, the numbers behind the Progress chart).
 */
export function buildWorkbook(history, exercises, routines) {
  const ordered = history.slice().sort((a, b) => compareSessions(a.session, b.session)); // oldest first
  const workoutName = (session) =>
    session.type === 'extra' ? 'Extra workout' : routines.get(session.routineId)?.name ?? 'Workout';
  const exName = (id) => exercises.get(id)?.name ?? id;

  const setRows = [header(['Date', 'Workout', 'Exercise', 'Set', 'Weight (kg)', 'Reps', 'As typed', 'Swapped for'])];
  const perExercise = new Map(); // exerciseId → [{session, sets}]

  for (const { session, sets, swaps } of ordered) {
    const bySession = new Map();
    for (const s of sets) {
      const swap = swaps.find((w) => w.substituteExerciseId === s.exerciseId);
      setRows.push([
        dateCell(session.date),
        workoutName(session),
        exName(s.exerciseId),
        s.setNumber,
        { value: s.weightKg, type: Number, format: KG },
        s.reps,
        `${s.enteredValue} ${s.enteredUnit}`,
        swap ? exName(swap.originalExerciseId) : null,
      ]);
      if (!bySession.has(s.exerciseId)) bySession.set(s.exerciseId, []);
      bySession.get(s.exerciseId).push(s);
    }
    for (const [id, exSets] of bySession) {
      if (!perExercise.has(id)) perExercise.set(id, []);
      perExercise.get(id).push({ session, sets: exSets });
    }
  }

  const progressRows = [header(['Exercise', 'Date', 'Workout', 'Top set (kg)', 'Est. 1RM (kg)'])];
  const ids = [...perExercise.keys()].sort((a, b) => exName(a).localeCompare(exName(b)));
  for (const id of ids) {
    for (const { session, sets } of perExercise.get(id)) {
      progressRows.push([
        exName(id),
        dateCell(session.date),
        workoutName(session),
        { value: topSetWeight(sets), type: Number, format: KG },
        { value: sessionE1RM(sets), type: Number, format: KG },
      ]);
    }
  }

  return [
    { sheet: 'Sets', data: setRows, stickyRowsCount: 1, columns: [{ width: 12 }, { width: 14 }, { width: 26 }, { width: 5 }, { width: 12 }, { width: 6 }, { width: 10 }, { width: 22 }] },
    { sheet: 'Progress', data: progressRows, stickyRowsCount: 1, columns: [{ width: 26 }, { width: 12 }, { width: 14 }, { width: 13 }, { width: 14 }] },
  ];
}

/** File name with the local date, e.g. gym-log-2026-12-04.xlsx */
export const exportFileName = (prefix, ext, isoDate) => `${prefix}-${isoDate}.${ext}`;
