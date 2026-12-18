import { useEffect, useRef, useState } from 'react';
import TabBar from './components/TabBar.jsx';
import Placeholder from './screens/Placeholder.jsx';
import Workout from './screens/Workout.jsx';
import Routines from './screens/Routines.jsx';
import Calendar from './screens/Calendar.jsx';
import Progress from './screens/Progress.jsx';
import { getDB } from './data/index.js';
import { getExercises, getRoutines, getWorkoutHistory } from './data/repo.js';
import { buildWidgetSummary } from './lib/widgetSummary.js';
import { createWidgetSync } from './lib/widgetSync.js';

const widgetSync = createWidgetSync();

export default function App() {
  const [tab, setTab] = useState('workout');
  const [db, setDb] = useState(null);
  const [error, setError] = useState(null);
  const [workoutKey, setWorkoutKey] = useState(0); // bump to start a fresh workout
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  useEffect(() => {
    getDB().then(setDb).catch(setError);
  }, []);

  // iPhone widget (off until connected in Progress → Your data). Runs after the data is saved, never before.
  useEffect(() => {
    if (!db) return undefined;
    return widgetSync.start(async () => {
      const [history, exercises, routines] = await Promise.all([getWorkoutHistory(db), getExercises(db), getRoutines(db)]);
      return buildWidgetSummary(history, exercises, routines, new Date());
    });
  }, [db]);
  const onDataChanged = () => { widgetSync.sync(); };

  // action (optional): {label, run} — e.g. Undo after deleting a set. Stays up a bit longer.
  const showToast = (text, action = null) => {
    clearTimeout(toastTimer.current);
    setToast({ text, action });
    toastTimer.current = setTimeout(() => setToast(null), action ? 6000 : 4000);
  };
  const runToastAction = () => {
    const run = toast?.action?.run;
    clearTimeout(toastTimer.current);
    setToast(null);
    run?.();
  };

  const onWorkoutDone = (session, routine) => {
    setWorkoutKey((k) => k + 1);
    if (!session) return showToast('Workout discarded');
    onDataChanged();
    showToast(`${session.type === 'extra' ? 'Extra workout' : routine.name} saved`);
  };

  const onStarted = () => {
    setWorkoutKey((k) => k + 1);
    setTab('workout');
  };

  // After a restore every screen must reload from the new data: remount them all.
  const [dataVersion, setDataVersion] = useState(0);
  const onRestored = (text) => {
    setDataVersion((v) => v + 1);
    setWorkoutKey((k) => k + 1);
    onDataChanged();
    showToast(text);
  };

  let screen;
  if (error) screen = <Placeholder title="Gym" note={`Could not open the database: ${error.message}`} />;
  else if (!db) screen = <section className="screen" aria-busy="true" />;
  else if (tab === 'workout') screen = <Workout key={`${dataVersion}-${workoutKey}`} db={db} onSaved={onWorkoutDone} onChanged={onDataChanged} onToast={showToast} />;
  else if (tab === 'routines') screen = <Routines key={dataVersion} db={db} onStarted={onStarted} />;
  else if (tab === 'calendar') screen = <Calendar key={dataVersion} db={db} onChanged={onDataChanged} onToast={showToast} />;
  else if (tab === 'progress') screen = <Progress key={dataVersion} db={db} onRestored={onRestored} widgetSync={widgetSync} />;

  return (
    <div className="app">
      {screen}
      {toast && (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          {toast.action && <button type="button" className="toast-action" onClick={runToastAction}>{toast.action.label}</button>}
        </div>
      )}
      <TabBar active={tab} onChange={setTab} />
    </div>
  );
}
