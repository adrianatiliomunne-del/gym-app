// Icons only + glowing dot under the active tab (Adrian's pick, option D, 8 Dec 2026).
// Glyphs drawn in the Lucide style (dumbbell, clipboard list, trending up, calendar days).
// Labels stay as aria-labels so screen readers still say "Workout", "Routines"...
export const TABS = [
  { id: 'workout', label: 'Workout', paths: [
    'M14.4 14.4 9.6 9.6',
    'M18.657 21.485a2 2 0 1 1-2.829-2.828l-1.767 1.768a2 2 0 1 1-2.829-2.829l6.364-6.364a2 2 0 1 1 2.829 2.829l-1.768 1.767a2 2 0 1 1 2.828 2.829z',
    'm21.5 21.5-1.4-1.4', 'M3.9 3.9 2.5 2.5',
    'M6.404 12.768a2 2 0 1 1-2.829-2.829l1.768-1.767a2 2 0 1 1-2.828-2.829l2.828-2.828a2 2 0 1 1 2.829 2.828l1.767-1.768a2 2 0 1 1 2.829 2.829z',
  ] },
  { id: 'routines', label: 'Routines', paths: [
    'M9 2h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z',
    'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2',
    'M12 11h4', 'M12 16h4', 'M8 11h.01', 'M8 16h.01',
  ] },
  { id: 'progress', label: 'Progress', paths: ['M22 7 13.5 15.5 8.5 10.5 2 17', 'M16 7h6v6'] },
  { id: 'calendar', label: 'Calendar', paths: [
    'M8 2v4', 'M16 2v4', 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
    'M3 10h18', 'M8 14h.01', 'M12 14h.01', 'M16 14h.01', 'M8 18h.01', 'M12 18h.01',
  ] },
];

export default function TabBar({ active, onChange }) {
  return (
    <nav className="tabbar" aria-label="Main">
      {TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          className="tab"
          aria-label={t.label}
          aria-current={active === t.id ? 'page' : undefined}
          onClick={() => onChange(t.id)}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" strokeWidth="1.8"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {t.paths.map((d) => <path key={d} d={d} />)}
          </svg>
          <span className="tab-dot" aria-hidden="true" />
        </button>
      ))}
    </nav>
  );
}
