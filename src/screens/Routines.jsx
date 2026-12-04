import { useEffect, useState } from 'react';
import { getExercises, getRoutineForDraft, getRoutinesInOrder, loadDraft, saveDraft } from '../data/repo.js';
import { draftHasTyping, extraRoutine, newDraft } from '../lib/draft.js';
import { toISODate } from '../lib/cycle.js';

/**
 * Routines list (SPEC §4.2, design/Routines.dc.html): the four routines + Extra workout.
 * Also shown on the Workout tab when no workout is open, with a different header.
 */
export default function Routines({ db, onStarted, eyebrow = 'Saved from your routine file', title = 'Routines' }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let live = true;
    (async () => {
      const [routines, exercises, draft] = await Promise.all([getRoutinesInOrder(db), getExercises(db), loadDraft(db)]);
      const names = new Map(exercises.map((e) => [e.id, e.name]));
      if (live) setData({ routines, names, draft });
    })().catch(setError);
    return () => { live = false; };
  }, [db]);

  const isOpen = (type, routineId) => data.draft && data.draft.type === type && data.draft.routineId === routineId;
  // "Resume" only when there is something to resume: typed numbers, a swap, or added exercises.
  const hasContent = (d) =>
    draftHasTyping(d) || d.items.some((i) => i.exerciseId !== i.slotExerciseId) || (d.type === 'extra' && d.items.length > 0);
  const resumable = (type, routineId) => isOpen(type, routineId) && hasContent(data.draft);

  const start = async (type, routine) => {
    try {
      const { draft } = data;
      if (isOpen(type, routine.id)) return onStarted(); // resume what's already open
      if (draftHasTyping(draft)) {
        const current = await getRoutineForDraft(db, draft);
        const ok = window.confirm(
          `You have an unfinished ${current?.name ?? 'workout'} with numbers typed in. ` +
          `Starting ${routine.name} will discard it. Continue?`,
        );
        if (!ok) return;
      }
      await saveDraft(db, newDraft(routine, toISODate(), type));
      onStarted();
    } catch (e) { setError(e); }
  };

  if (error) return <section className="screen"><p className="placeholder">Something went wrong: {error.message}</p></section>;
  if (!data) return <section className="screen" aria-busy="true" />;

  const setsPer = data.routines[0]?.setsPerExercise ?? 2;

  return (
    <section className="screen">
      <header className="screen-header">
        <div>
          <div className="screen-eyebrow">{eyebrow}</div>
          <h1 className="screen-title">{title}</h1>
        </div>
      </header>

      <div className="routine-list">
        {data.routines.map((r) => (
          <div className="routine-card" key={r.id}>
            <div className="routine-info">
              <div className="routine-name">{r.name}</div>
              <div className="routine-meta">
                {r.exercises.length} exercises · {r.setsPerExercise} sets each
              </div>
              <div className="routine-preview">
                {r.exercises.map((s) => data.names.get(s.exerciseId) ?? s.exerciseId).join(', ')}
              </div>
            </div>
            <button type="button" className="btn-outline" onClick={() => start('cycle', r)}>
              {resumable('cycle', r.id) ? 'Resume' : 'Start'}
            </button>
          </div>
        ))}

        <div className="routine-card extra">
          <div className="routine-info">
            <div className="routine-name">Extra workout</div>
            <div className="routine-preview">Start empty and add exercises as you go</div>
          </div>
          <button type="button" className="btn-small-primary" onClick={() => start('extra', extraRoutine(setsPer))}>
            {resumable('extra', null) ? 'Resume' : 'Start workout'}
          </button>
        </div>
      </div>
    </section>
  );
}
