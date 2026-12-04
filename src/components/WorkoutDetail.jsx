import { displayWeight } from '../lib/units.js';

/**
 * Sets of one saved workout, grouped by exercise in the order logged. Used by History and Calendar.
 * onDelete (optional): shows a "Delete workout" button; the caller asks for confirmation.
 */
export default function WorkoutDetail({ sets, swaps, exercises, onDelete }) {
  return (
    <div className="history-detail">
      {groupByExercise(sets).map(({ exerciseId, sets: exSets }) => {
        const ex = exercises.get(exerciseId);
        const unit = exSets[0]?.enteredUnit ?? ex?.unit ?? 'kg';
        const swap = swaps.find((w) => w.substituteExerciseId === exerciseId);
        return (
          <div key={exerciseId} className="history-ex">
            <div>
              <div className="history-ex-name">{ex?.name ?? exerciseId}</div>
              {swap && <div className="history-ex-sub">Swapped for {exercises.get(swap.originalExerciseId)?.name}</div>}
            </div>
            <div className="history-ex-sets">
              {exSets.map((s) => `${displayWeight(s, unit)} ${unit} × ${s.reps}`).join(' · ')}
            </div>
          </div>
        );
      })}
      {onDelete && (
        <button type="button" className="btn-text danger workout-delete" onClick={onDelete}>Delete workout</button>
      )}
    </div>
  );
}

/** One group per exercise, in the order it first appears. */
export function groupByExercise(sets) {
  const groups = [];
  const index = new Map();
  for (const s of sets) {
    if (!index.has(s.exerciseId)) {
      index.set(s.exerciseId, groups.length);
      groups.push({ exerciseId: s.exerciseId, sets: [] });
    }
    groups[index.get(s.exerciseId)].sets.push(s);
  }
  return groups;
}
