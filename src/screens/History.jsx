import { useEffect, useState } from 'react';
import WorkoutDetail, { groupByExercise } from '../components/WorkoutDetail.jsx';
import { deleteSession, deleteSet, getExercises, getRoutines, getWorkoutHistory, undoDelete } from '../data/repo.js';
import { formatMinutes, workoutMinutes } from '../lib/duration.js';

const formatDate = (iso, opts) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', opts);
};

/**
 * Workout tab when no workout is open: past workouts, newest first.
 * Tap one to see its sets. New workouts are started from the Routines tab.
 */
export default function History({ db, onChanged, onToast }) {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null);
  const [error, setError] = useState(null);
  const [version, setVersion] = useState(0); // bump to reload after a delete

  useEffect(() => {
    let live = true;
    Promise.all([getWorkoutHistory(db), getExercises(db), getRoutines(db)])
      .then(([history, exercises, routines]) => live && setData({
        history,
        exercises: new Map(exercises.map((e) => [e.id, e])),
        routines: new Map(routines.map((r) => [r.id, r])),
      }))
      .catch(setError);
    return () => { live = false; };
  }, [db, version]);

  const remove = async (session, name, date) => {
    if (!window.confirm(`Delete ${name} from ${date}? This can't be undone.`)) return;
    try {
      await deleteSession(db, session.id);
      onChanged?.();
      setOpen(null);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(e);
    }
  };


  const removeSet = async (set) => {
    try {
      const snap = await deleteSet(db, set.id);
      setVersion((v) => v + 1);
      if (!snap) return;
      onChanged?.();
      onToast?.(snap.session ? 'Set and workout deleted' : 'Set deleted', {
        label: 'Undo',
        run: () => undoDelete(db, snap).then(() => { setVersion((v) => v + 1); onChanged?.(); }).catch(setError),
      });
    } catch (e) {
      setError(e);
    }
  };

  if (error) return <section className="screen"><p className="placeholder">Something went wrong: {error.message}</p></section>;
  if (!data) return <section className="screen" aria-busy="true" />;

  const thisYear = new Date().getFullYear();

  return (
    <section className="screen">
      <header className="screen-header">
        <div>
          <div className="screen-eyebrow">Start a new one from Routines</div>
          <h1 className="screen-title">Previous workouts</h1>
        </div>
      </header>

      {data.history.length === 0 ? (
        <p className="placeholder">No workouts yet. Pick a routine in the Routines tab to log your first one.</p>
      ) : (
        <ul className="history-list">
          {data.history.map(({ session, sets, swaps }) => {
            const isExtra = session.type === 'extra';
            const routine = data.routines.get(session.routineId);
            const name = isExtra ? 'Extra workout' : routine?.name ?? 'Workout';
            const label = isExtra ? 'Ex' : routine?.label ?? '';
            const exCount = groupByExercise(sets).length;
            const expanded = open === session.id;
            const [y] = session.date.split('-').map(Number);
            const date = formatDate(session.date, y === thisYear
              ? { weekday: 'short', month: 'short', day: 'numeric' }
              : { month: 'short', day: 'numeric', year: 'numeric' });
            return (
              <li key={session.id} className="history-item">
                <button type="button" className="history-row" aria-expanded={expanded}
                  onClick={() => setOpen(expanded ? null : session.id)}>
                  <span className={`history-tag${isExtra ? ' extra' : ''}`}>{label}</span>
                  <span className="history-main">
                    <span className="history-name">{name}</span>
                    <span className="history-meta">
                      {exCount} {exCount === 1 ? 'exercise' : 'exercises'} · {sets.length} {sets.length === 1 ? 'set' : 'sets'}
                      {workoutMinutes(session) != null && ` · ${formatMinutes(workoutMinutes(session))}`}
                    </span>
                  </span>
                  <span className="history-date">{date}</span>
                </button>
                {expanded && (
                  <WorkoutDetail sets={sets} swaps={swaps} exercises={data.exercises}
                    onDelete={() => remove(session, name, date)} onDeleteSet={removeSet} />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
