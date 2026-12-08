// Workout clock (8 Dec 2026): the whole workout is timed, from Start to Finish. No rest timer.

/** "38:12" or "1:02:05" for a running clock. */
export function formatClock(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

// A workout left open overnight and finished the next day has no real duration.
const MAX_MINUTES = 5 * 60;

/** Whole minutes from start to finish, or null when unknown or not believable. */
export function workoutMinutes(session) {
  if (!session?.startedAt || !session?.createdAt) return null;
  const ms = Date.parse(session.createdAt) - Date.parse(session.startedAt);
  if (!Number.isFinite(ms) || ms < 0) return null;
  const min = Math.round(ms / 60000);
  return min > MAX_MINUTES ? null : Math.max(1, min);
}

/** "52 min" or "1 h 15 min". */
export function formatMinutes(min) {
  if (min == null) return '';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
