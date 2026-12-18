// The small summary an iPhone widget reads (SPEC.md section 5, "Widget sync").
// Pure: takes the saved workouts and returns plain JSON. Nothing else ever leaves the phone.
import { toISODate } from './cycle.js';

export const SUMMARY_DAYS = 120;

const round1 = (n) => Math.round(n * 10) / 10; // 80 lb = 36.2873896 kg → 36.3, as the app shows it

/** One top set per exercise, in the order logged: heaviest weight, then more reps. Compared at full precision. */
function topSets(sets, exercises) {
  const best = new Map(); // a Map keeps the order in which each exercise first appears
  for (const s of sets) {
    const top = best.get(s.exerciseId);
    if (!top || s.weightKg > top.weightKg || (s.weightKg === top.weightKg && s.reps > top.reps)) best.set(s.exerciseId, s);
  }
  const byId = new Map(exercises.map((e) => [e.id, e]));
  return [...best.values()].map((s) => {
    const ex = byId.get(s.exerciseId);
    return { exercise: ex?.name ?? s.exerciseId, weightKg: round1(s.weightKg), reps: s.reps, perSide: ex?.perSide === true };
  });
}

/**
 * history: from getWorkoutHistory(db) (real saved sets only, newest first). exercises, routines: lists.
 * There is no "days since" on purpose: it goes stale, so the widget works it out from the date.
 */
export function buildWidgetSummary(history, exercises, routines, now = new Date()) {
  const trained = history.filter((h) => h.sets.length > 0);
  const cutoff = toISODate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - SUMMARY_DAYS));
  const trainedDates = [...new Set(trained.map((h) => h.session.date))].filter((d) => d >= cutoff).sort();

  let lastSession = null;
  if (trained.length > 0) {
    const { session, sets } = trained[0];
    const extra = session.type === 'extra';
    const routine = routines.find((r) => r.id === session.routineId);
    lastSession = {
      date: session.date,
      name: extra ? 'Extra' : routine?.name ?? 'Workout',
      label: extra ? 'EX' : routine?.label ?? '',
      topSets: topSets(sets, exercises),
    };
  }
  return { schema: 1, updatedAt: now.toISOString(), trainedDates, lastSession };
}
