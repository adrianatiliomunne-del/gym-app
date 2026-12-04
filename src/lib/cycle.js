// Session ordering and dates. (The "Next up" cycle was removed on 4 Dec 2026:
// he picks the routine himself each time.)

/** Chronological order: by date, then by when the session was saved (two on one day). */
export function compareSessions(a, b) {
  return a.date.localeCompare(b.date) || (a.createdAt ?? '').localeCompare(b.createdAt ?? '');
}

/** Local calendar date as "YYYY-MM-DD" (not UTC — a late-night session stays on its own day). */
export function toISODate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
