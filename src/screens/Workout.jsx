import { useCallback, useEffect, useState } from 'react';
import ExerciseCard from '../components/ExerciseCard.jsx';
import ExercisePicker from '../components/ExercisePicker.jsx';
import Sheet from '../components/Sheet.jsx';
import History from './History.jsx';
import {
  addExercise, clearDraft, getExercises, getGhostSets, getRoutineForDraft,
  loadDraft, saveDraft, saveSession, setExerciseUnit,
} from '../data/repo.js';
import { draftToSave, itemHasTyping, newItem } from '../lib/draft.js';
import { toISODate } from '../lib/cycle.js';
import WorkoutClock from '../components/WorkoutClock.jsx';

const formatDate = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
};

/**
 * Log a workout (SPEC §4.1). Shows the open draft (started from Routines, or unfinished).
 * With nothing open it shows previous workouts (new ones start from the Routines tab).
 * Typed numbers are stored in the draft on every change.
 */
export default function Workout({ db, onSaved, onChanged, onToast }) {
  const [loaded, setLoaded] = useState(false);
  const [routine, setRoutine] = useState(null);
  const [draft, setDraft] = useState(null);
  const [exercises, setExercises] = useState(new Map());
  const [ghosts, setGhosts] = useState({});
  const [menuFor, setMenuFor] = useState(null);
  const [picker, setPicker] = useState(null); // {mode:'swap', idx} | {mode:'add'}
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let live = true;
    (async () => {
      const [saved, list] = await Promise.all([loadDraft(db), getExercises(db)]);
      const r = saved ? await getRoutineForDraft(db, saved) : null;
      if (!live) return;
      setExercises(new Map(list.map((e) => [e.id, e])));
      setRoutine(r);
      setDraft(r ? saved : null); // a draft whose routine no longer exists is ignored, not deleted
      setLoaded(true);
    })().catch(setError);
    return () => { live = false; };
  }, [db]);

  // Ghost numbers for whatever exercises are on screen (changes after a swap or add).
  const idKey = draft?.items.map((i) => i.exerciseId).join('|');
  useEffect(() => {
    if (!draft || !routine) return;
    let live = true;
    Promise.all(
      draft.items.map((i) => getGhostSets(db, i.exerciseId, routine, routine.setsPerExercise).then((g) => [i.exerciseId, g])),
    ).then((entries) => live && setGhosts(Object.fromEntries(entries))).catch(setError);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, routine, idKey]);

  const update = (fn) => {
    const next = fn(draft);
    setDraft(next);
    saveDraft(db, next).catch(setError);
  };

  const setCell = (itemIdx, setIdx, field, value) =>
    update((d) => ({
      ...d,
      items: d.items.map((it, i) => i !== itemIdx ? it : {
        ...it, sets: it.sets.map((row, j) => (j === setIdx ? { ...row, [field]: value } : row)),
      }),
    }));

  const replaceExercise = (itemIdx, exerciseId) => {
    const item = draft.items[itemIdx];
    if (itemHasTyping(item) && !window.confirm('Swapping clears the numbers typed for this exercise. Continue?')) return;
    update((d) => ({
      ...d,
      items: d.items.map((it, i) => i !== itemIdx ? it : {
        ...newItem(exerciseId, routine.setsPerExercise), slotExerciseId: it.slotExerciseId,
      }),
    }));
    setPicker(null);
  };

  const appendExercise = (exerciseId) => {
    update((d) => ({ ...d, items: [...d.items, newItem(exerciseId, routine.setsPerExercise)] }));
    setPicker(null);
  };

  const removeExercise = (itemIdx) => {
    setMenuFor(null);
    const item = draft.items[itemIdx];
    if (itemHasTyping(item) && !window.confirm('Remove this exercise and the numbers typed for it?')) return;
    update((d) => ({ ...d, items: d.items.filter((_, i) => i !== itemIdx) }));
  };

  const pick = (exerciseId) => (picker.mode === 'swap' ? replaceExercise(picker.idx, exerciseId) : appendExercise(exerciseId));

  const createAndPick = async (name) => {
    try {
      const variationOf = picker.mode === 'swap' ? draft.items[picker.idx].slotExerciseId : null;
      const ex = await addExercise(db, { name, variationOf });
      setExercises((m) => new Map(m).set(ex.id, ex));
      pick(ex.id);
    } catch (e) { setError(e); }
  };

  const changeUnit = async (exerciseId, unit) => {
    setMenuFor(null);
    try {
      await setExerciseUnit(db, exerciseId, unit);
      setExercises((m) => new Map(m).set(exerciseId, { ...m.get(exerciseId), unit }));
    } catch (e) { setError(e); }
  };

  const unitOf = useCallback((id) => exercises.get(id)?.unit ?? 'kg', [exercises]);
  const closeMenu = useCallback(() => setMenuFor(null), []);

  const save = async () => {
    setBusy(true);
    try {
      const { session } = draftToSave(draft, unitOf);
      const saved = await saveSession(db, session, { clearDraft: true });
      onSaved(saved, routine);
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  const discard = async () => {
    if (!window.confirm('Discard this workout? Everything typed in it will be deleted.')) return;
    try {
      await clearDraft(db);
      onSaved(null, routine);
    } catch (e) { setError(e); }
  };

  if (error) return <section className="screen"><p className="placeholder">Something went wrong: {error.message}</p></section>;
  if (!loaded) return <section className="screen" aria-busy="true" />;
  if (!draft) return <History db={db} onChanged={onChanged} onToast={onToast} />;

  const isExtra = draft.type === 'extra';
  const isPast = draft.date !== toISODate();
  const eyebrow = isPast ? 'Unfinished workout' : 'Gray numbers are last time';

  const summary = confirming ? draftToSave(draft, unitOf).counts : null;
  const skipped = summary ? summary.partial + summary.invalid : 0;
  const onScreen = new Set(draft.items.map((i) => i.exerciseId));

  return (
    <section className="screen workout">
      <header className="screen-header">
        <div>
          <div className="screen-eyebrow">{eyebrow}</div>
          <h1 className="screen-title">{routine.name}</h1>
        </div>
        {isPast || !draft.startedAt
          ? <div className="screen-meta">{formatDate(draft.date)}</div>
          : <WorkoutClock startedAt={draft.startedAt} />}
      </header>

      <div className="workout-list">
        {isExtra && draft.items.length === 0 && (
          <p className="empty-note">Add the exercises you want to do. Gray numbers will show your last time for each.</p>
        )}
        {draft.items.map((item, idx) => {
          const ex = exercises.get(item.exerciseId);
          return (
            <ExerciseCard
              key={`${idx}-${item.exerciseId}`}
              item={item}
              name={ex?.name ?? item.exerciseId}
              originalName={exercises.get(item.slotExerciseId)?.name}
              unit={unitOf(item.exerciseId)}
              ghosts={ghosts[item.exerciseId]}
              menuOpen={menuFor === idx}
              onToggleMenu={() => setMenuFor(menuFor === idx ? null : idx)}
              onCloseMenu={closeMenu}
              onChange={(setIdx, field, value) => setCell(idx, setIdx, field, value)}
              onSwap={isExtra ? null : () => { setMenuFor(null); setPicker({ mode: 'swap', idx }); }}
              onUndoSwap={() => { setMenuFor(null); replaceExercise(idx, item.slotExerciseId); }}
              onRemove={isExtra ? () => removeExercise(idx) : null}
              onUnit={(u) => changeUnit(item.exerciseId, u)}
            />
          );
        })}
        {isExtra && (
          <button type="button" className="add-exercise" onClick={() => setPicker({ mode: 'add' })}>+ Add exercise</button>
        )}
      </div>

      <div className="finish-bar">
        <button type="button" className="btn-primary" onClick={() => setConfirming(true)}>Finish workout</button>
      </div>

      {picker && (
        <ExercisePicker
          title={picker.mode === 'swap' ? `Swap ${exercises.get(draft.items[picker.idx].slotExerciseId)?.name}` : 'Add exercise'}
          note={picker.mode === 'swap' ? 'For this workout only. Each exercise keeps its own chart.' : null}
          exercises={[...exercises.values()]}
          excludeIds={onScreen}
          onPick={pick}
          onCreate={createAndPick}
          onClose={() => setPicker(null)}
        />
      )}

      {confirming && (
        <Sheet title={`Finish ${isExtra ? 'extra workout' : routine.name}?`} onClose={() => setConfirming(false)}>
          {summary.complete === 0 ? (
            <p className="sheet-note">Nothing typed yet. Type at least one set (weight and reps) to save.</p>
          ) : (
            <p className="sheet-note">
              {summary.complete} {summary.complete === 1 ? 'set' : 'sets'} will be saved.
              {skipped > 0 && ` ${skipped} ${skipped === 1 ? 'set is' : 'sets are'} missing weight or reps (or can't be read) and won't be saved.`}
            </p>
          )}
          <div className="sheet-actions">
            <button type="button" className="btn-primary" disabled={busy || summary.complete === 0} onClick={save}>
              {busy ? 'Saving…' : 'Save workout'}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setConfirming(false)}>Keep logging</button>
            <button type="button" className="btn-text danger" onClick={discard}>Discard workout</button>
          </div>
        </Sheet>
      )}
    </section>
  );
}
