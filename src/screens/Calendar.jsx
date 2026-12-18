import { useEffect, useState } from 'react';
import WorkoutDetail from '../components/WorkoutDetail.jsx';
import { deleteSession, deleteSet, getExercises, getRoutines, getWorkoutHistory, undoDelete } from '../data/repo.js';
import { formatMinutes, workoutMinutes } from '../lib/duration.js';
import { addMonths, byDate, countInMonth, monthGrid, monthTitle } from '../lib/calendar.js';
import { compareSessions, toISODate } from '../lib/cycle.js';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const longDate = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
};

/**
 * Calendar tab (SPEC §4.4, design/Calendar.dc.html). Monday-first month grid; trained days are
 * accent-coloured with the routine label, extra workouts white (glass) with "Ex", today outlined.
 * No weekly count, no streaks (hard rule 5). Tap a trained day to see its workout below.
 */
export default function Calendar({ db, onChanged, onToast }) {
  const today = toISODate();
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [selected, setSelected] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [version, setVersion] = useState(0); // bump to reload after a delete

  useEffect(() => {
    let live = true;
    Promise.all([getWorkoutHistory(db), getExercises(db), getRoutines(db)])
      .then(([history, exercises, routines]) => live && setData({
        history,
        days: byDate(history.slice().sort((a, b) => compareSessions(a.session, b.session)), (h) => h.session.date),
        exercises: new Map(exercises.map((e) => [e.id, e])),
        routines: new Map(routines.map((r) => [r.id, r])),
      }))
      .catch(setError);
    return () => { live = false; };
  }, [db, version]);

  if (error) return <section className="screen"><p className="placeholder">Something went wrong: {error.message}</p></section>;
  if (!data) return <section className="screen" aria-busy="true" />;

  const grid = monthGrid(cursor.year, cursor.month);
  const total = countInMonth(data.history.map((h) => h.session), cursor);
  const labelOf = ({ session }) =>
    session.type === 'extra' ? 'Ex' : data.routines.get(session.routineId)?.label ?? '•';
  const nameOf = ({ session }) =>
    session.type === 'extra' ? 'Extra workout' : data.routines.get(session.routineId)?.name ?? 'Workout';

  const go = (n) => { setCursor((c) => addMonths(c, n)); setSelected(null); };
  const selectedItems = selected ? data.days.get(selected) ?? [] : [];

  const remove = async (h) => {
    const [y, m, d] = h.session.date.split('-').map(Number);
    const date = new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    if (!window.confirm(`Delete ${nameOf(h)} from ${date}? This can't be undone.`)) return;
    try {
      await deleteSession(db, h.session.id);
      onChanged?.();
      if (selectedItems.length <= 1) setSelected(null); // that day has no workout left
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

  return (
    <section className="screen">
      <header className="cal-header">
        <button type="button" className="cal-nav" aria-label="Previous month" onClick={() => go(-1)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
        </button>
        <div className="cal-title">
          <h1>{monthTitle(cursor)}</h1>
          <div className="cal-total">{total} {total === 1 ? 'session' : 'sessions'}</div>
        </div>
        <button type="button" className="cal-nav" aria-label="Next month" onClick={() => go(1)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
        </button>
      </header>

      <div key={`${cursor.year}-${cursor.month}`} className="cal-grid" role="grid" aria-label={monthTitle(cursor)}>
        <div className="cal-row cal-weekdays" role="row">
          {WEEKDAYS.map((w, i) => <span key={i} role="columnheader">{w}</span>)}
        </div>
        {grid.map((week, wi) => (
          <div className="cal-row" role="row" key={wi}>
            {week.map((d) => {
              const items = data.days.get(d.iso) ?? [];
              // A routine workout wins the cell colour/label over an extra on the same day; "+" marks a 2nd session.
              const primary = items.find((h) => h.session.type !== 'extra') ?? items[0];
              const isExtraOnly = items.length > 0 && items.every((h) => h.session.type === 'extra');
              const cls = [
                'cal-day',
                !d.inMonth && 'out',
                items.length > 0 && (isExtraOnly ? 'extra' : 'trained'),
                d.iso === today && 'today',
                d.iso === selected && 'selected',
              ].filter(Boolean).join(' ');
              const label = primary ? labelOf(primary) : null;
              const aria = `${longDate(d.iso)}${items.length ? `: ${items.map(nameOf).join(' and ')}` : ''}`;
              return (
                <div className="cal-cell" role="gridcell" key={d.iso}>
                  <button type="button" className={cls} aria-label={aria} aria-pressed={d.iso === selected}
                    disabled={items.length === 0}
                    onClick={() => setSelected(selected === d.iso ? null : d.iso)}>
                    <span>{d.day}</span>
                    {label && <span className="cal-label">{label}{items.length > 1 ? '+' : ''}</span>}
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <div className="cal-legend">
        <span><i className="sw trained" />Routine</span>
        <span><i className="sw extra" />Extra workout</span>
        <span><i className="sw today" />Today</span>
      </div>

      {selected && (
        <div key={selected} className="cal-detail">
          <div className="cal-detail-date">{longDate(selected)}</div>
          {selectedItems.map((h) => (
            <div key={h.session.id} className="cal-detail-session">
              <div className="cal-detail-name">
                {nameOf(h)}
                {workoutMinutes(h.session) != null && <span className="cal-detail-time duration"> · {formatMinutes(workoutMinutes(h.session))}</span>}
              </div>
              <WorkoutDetail sets={h.sets} swaps={h.swaps} exercises={data.exercises}
                onDelete={() => remove(h)} onDeleteSet={removeSet} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
