// "Last backup" line under Your data. On iPhone the app's data lives only on the phone, so a
// recent backup file is the only protection (hard rule 7). Stale after 14 days or if never done.
export const STALE_AFTER_DAYS = 14;

/** iso: when the last JSON backup was downloaded (or null). now: Date. Uses local calendar days. */
export function backupAge(iso, now = new Date()) {
  const then = iso ? new Date(iso) : null;
  if (!then || Number.isNaN(then.getTime())) return { label: 'Last backup: never', stale: true };
  const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.max(0, Math.round((day(now) - day(then)) / 86_400_000));
  const label = days === 0 ? 'Last backup: today' : days === 1 ? 'Last backup: yesterday' : `Last backup: ${days} days ago`;
  return { label, stale: days >= STALE_AFTER_DAYS };
}
