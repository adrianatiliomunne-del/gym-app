import { useEffect, useState } from 'react';
import { formatClock } from '../lib/duration.js';

/** Time since the workout started, ticking every second. Worked out from the start time,
 *  so it stays right after the phone locks or the app is closed and reopened. */
export default function WorkoutClock({ startedAt }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const t = formatClock(now - Date.parse(startedAt));
  return (
    <div className="clock" role="timer" aria-label={`Workout time ${t}`}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
      </svg>
      {t}
    </div>
  );
}
