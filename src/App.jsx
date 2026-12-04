import { useEffect, useRef, useState } from 'react';
import TabBar from './components/TabBar.jsx';
import Placeholder from './screens/Placeholder.jsx';
import Workout from './screens/Workout.jsx';
import Routines from './screens/Routines.jsx';
import Calendar from './screens/Calendar.jsx';
import Progress from './screens/Progress.jsx';
import { getDB } from './data/index.js';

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

  const showToast = (text) => {
    clearTimeout(toastTimer.current);
    setToast(text);
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  };

  const onWorkoutDone = (session, routine) => {
    setWorkoutKey((k) => k + 1);
    if (!session) return showToast('Workout discarded');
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
    showToast(text);
  };

  let screen;
  if (error) screen = <Placeholder title="Gym" note={`Could not open the database: ${error.message}`} />;
  else if (!db) screen = <section className="screen" aria-busy="true" />;
  else if (tab === 'workout') screen = <Workout key={`${dataVersion}-${workoutKey}`} db={db} onSaved={onWorkoutDone} />;
  else if (tab === 'routines') screen = <Routines key={dataVersion} db={db} onStarted={onStarted} />;
  else if (tab === 'calendar') screen = <Calendar key={dataVersion} db={db} />;
  else if (tab === 'progress') screen = <Progress key={dataVersion} db={db} onRestored={onRestored} />;

  return (
    <div className="app">
      {screen}
      {toast && <div className="toast" role="status">{toast}</div>}
      <TabBar active={tab} onChange={setTab} />
    </div>
  );
}
