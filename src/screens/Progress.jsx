import { useEffect, useState } from 'react';
import ProgressChart from '../components/ProgressChart.jsx';
import DataExport from '../components/DataExport.jsx';
import CountUp from '../components/CountUp.jsx';
import { getExerciseHistory, getExercises, getSwappedOutSessions, getTrainedExerciseIds } from '../data/repo.js';
import { buildSeries, summarize } from '../lib/progress.js';
import { displayWeight, formatWeight } from '../lib/units.js';

const shortDate = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};
const signed = (v) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${formatWeight(Math.abs(v))} kg`;

/**
 * Progress tab (SPEC §4.3, design/Progress.dc.html): pick an exercise, see latest Est. 1RM and
 * top set weight with change since the first session, the two-line chart, and the last session.
 * Same exercise on different days = one chart. No PR highlights (hard rule 5).
 */
export default function Progress({ db, onRestored, widgetSync }) {
  const [exercises, setExercises] = useState(null);
  const [selected, setSelected] = useState(null);
  const [view, setView] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let live = true;
    Promise.all([getExercises(db), getTrainedExerciseIds(db)])
      .then(([list, trained]) => {
        if (!live) return;
        const trainedSet = new Set(trained);
        const usable = list.filter((e) => !e.archived || trainedSet.has(e.id));
        setExercises({ list: usable, trained: trainedSet });
        setSelected(trained[0] ?? usable.sort((a, b) => a.name.localeCompare(b.name))[0]?.id ?? null);
      })
      .catch(setError);
    return () => { live = false; };
  }, [db]);

  useEffect(() => {
    if (!selected) return;
    let live = true;
    Promise.all([getExerciseHistory(db, selected), getSwappedOutSessions(db, selected)])
      .then(([history, swappedOut]) => live && setView({
        id: selected,
        series: buildSeries(history, swappedOut),
        lastSets: history[history.length - 1]?.sets ?? [],
      }))
      .catch(setError);
    return () => { live = false; };
  }, [db, selected]);

  if (error) return <section className="screen"><p className="placeholder">Something went wrong: {error.message}</p></section>;
  if (!exercises) return <section className="screen" aria-busy="true" />;

  const byName = (a, b) => a.name.localeCompare(b.name);
  const trainedList = exercises.list.filter((e) => exercises.trained.has(e.id)).sort(byName);
  const otherList = exercises.list.filter((e) => !exercises.trained.has(e.id)).sort(byName);
  const ex = exercises.list.find((e) => e.id === selected);
  const ready = view && view.id === selected;
  const sum = ready ? summarize(view.series) : null;
  const hasCarried = ready && view.series.some((p) => p.carried);
  const lastUnit = view?.lastSets[0]?.enteredUnit ?? ex?.unit ?? 'kg';

  return (
    <section className="screen">
      <header className="screen-header">
        <div><h1 className="screen-title">Progress</h1></div>
      </header>

      <div className="progress-body">
        <label className="select-wrap">
          <span className="visually-hidden">Exercise</span>
          <select value={selected ?? ''} onChange={(e) => setSelected(e.target.value)}>
            {trainedList.length > 0 && (
              <optgroup label="Trained">
                {trainedList.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </optgroup>
            )}
            {otherList.length > 0 && (
              <optgroup label="No sessions yet">
                {otherList.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </optgroup>
            )}
          </select>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        </label>

        {ready && !sum && (
          <p className="placeholder">No sessions logged for {ex?.name} yet. Its chart starts after the first workout you save with it.</p>
        )}

        {sum && (
          <>
            <div className="stats">
              <div className="stat">
                <div className="stat-value"><CountUp key={`e-${selected}`} value={sum.latest.e1rm} format={formatWeight} /> kg</div>
                <div className="stat-label">Est. 1RM</div>
                <div className="stat-change accent">
                  {sum.sessions > 1 ? `${signed(sum.change.e1rm)} since ${shortDate(sum.firstDate)}` : 'First session'}
                </div>
              </div>
              <div className="stat">
                <div className="stat-value"><CountUp key={`t-${selected}`} value={sum.latest.top} format={formatWeight} /> kg</div>
                <div className="stat-label">Top set weight</div>
                <div className="stat-change">
                  {sum.sessions > 1 ? `${signed(sum.change.top)} since ${shortDate(sum.firstDate)}` : 'First session'}
                </div>
              </div>
            </div>

            <ProgressChart key={selected} series={view.series} name={ex?.name ?? ''} />

            <div className="legend">
              <span><svg width="22" height="10" aria-hidden="true"><line x1="0" y1="5" x2="22" y2="5" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" /></svg>Est. 1RM</span>
              <span><svg width="22" height="10" aria-hidden="true"><line x1="0" y1="5" x2="22" y2="5" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" /></svg>Top set weight</span>
              {hasCarried && (
                <span><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5.5" fill="var(--bg)" stroke="var(--ink)" strokeWidth="2" /></svg>Swap day (carried forward)</span>
              )}
            </div>

            <div className="last-session">
              <span>Last session</span>
              <span>{view.lastSets.map((s) => `${displayWeight(s, lastUnit)} ${lastUnit} × ${s.reps}`).join(' · ')}</span>
            </div>
            <p className="footnote">Est. 1RM = weight × (1 + reps ÷ 30), best set of each session.</p>
          </>
        )}

        <DataExport db={db} onRestored={onRestored} widgetSync={widgetSync} />
      </div>
    </section>
  );
}
