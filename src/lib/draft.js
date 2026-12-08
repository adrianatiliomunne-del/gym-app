// An in-progress workout ("draft"): what is typed on the Workout screen before Finish.
// Kept as raw text so nothing is lost or rounded while typing; converted only on save.
import { parseNumber, toStoredWeight } from './units.js';

/** Fresh draft for a routine: one item per slot, empty set rows. */
export function newDraft(routine, date, type = 'cycle') {
  return {
    type,
    routineId: type === 'cycle' ? routine.id : null,
    date,
    startedAt: new Date().toISOString(),
    items: routine.exercises.map((slot) => newItem(slot.exerciseId, routine.setsPerExercise)),
  };
}

export function newItem(exerciseId, setsPerExercise = 2) {
  return {
    slotExerciseId: exerciseId, // what the routine says
    exerciseId, // what is actually done (differs after a swap)
    sets: Array.from({ length: setsPerExercise }, () => ({ weight: '', reps: '' })),
  };
}

/**
 * 'empty'    nothing typed
 * 'complete' valid weight AND whole-number reps ≥ 1 → will be saved
 * 'partial'  only one of the two typed → not saved
 * 'invalid'  something typed that is not a valid number → not saved
 */
export function rowStatus(row) {
  const hasW = row.weight.trim() !== '';
  const hasR = row.reps.trim() !== '';
  if (!hasW && !hasR) return 'empty';
  const w = parseNumber(row.weight);
  const r = parseNumber(row.reps);
  const wBad = hasW && w === null;
  const rBad = hasR && !(r !== null && Number.isInteger(r) && r >= 1);
  if (wBad || rBad) return 'invalid';
  if (hasW && hasR) return 'complete';
  return 'partial';
}

export const itemHasTyping = (item) => item.sets.some((row) => rowStatus(row) !== 'empty');
export const draftHasTyping = (draft) => !!draft && draft.items.some(itemHasTyping);

/**
 * Stand-in "routine" for an extra workout: no fixed exercises, he adds them as he goes.
 * Extra sessions never advance the cycle (hard rule 6).
 */
export function extraRoutine(setsPerExercise = 2) {
  return { id: null, name: 'Extra workout', label: 'Ex', setsPerExercise, exercises: [] };
}

/**
 * Convert a draft into saveSession() input.
 * unitOf(exerciseId) → 'kg' | 'lb': the label shown next to the box is the unit the number is read in.
 */
export function draftToSave(draft, unitOf) {
  const sets = [];
  const swaps = [];
  const counts = { complete: 0, partial: 0, invalid: 0 };
  for (const item of draft.items) {
    item.sets.forEach((row, i) => {
      const status = rowStatus(row);
      if (status === 'empty') return;
      counts[status]++;
      if (status !== 'complete') return;
      sets.push({
        exerciseId: item.exerciseId,
        setNumber: i + 1,
        reps: parseNumber(row.reps),
        ...toStoredWeight(row.weight, unitOf(item.exerciseId)),
      });
    });
    if (item.exerciseId !== item.slotExerciseId) {
      swaps.push({ originalExerciseId: item.slotExerciseId, substituteExerciseId: item.exerciseId, temporary: true });
    }
  }
  return {
    session: { date: draft.date, routineId: draft.routineId, type: draft.type, sets, swaps, startedAt: draft.startedAt ?? null },
    counts,
  };
}
