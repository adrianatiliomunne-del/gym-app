// Icon paths copied from design/Main.dc.html.
export const TABS = [
  { id: 'workout', label: 'Workout', icon: 'M6 4v16M18 4v16M3 8v8M21 8v8M6 12h12' },
  { id: 'routines', label: 'Routines', icon: 'M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1' },
  { id: 'progress', label: 'Progress', icon: 'M4 19V5M4 19h16M8 15l4-4 3 3 5-6' },
  { id: 'calendar', label: 'Calendar', icon: 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4' },
];

export default function TabBar({ active, onChange }) {
  return (
    <nav className="tabbar" aria-label="Main">
      {TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          className="tab"
          aria-current={active === t.id ? 'page' : undefined}
          onClick={() => onChange(t.id)}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={t.icon} />
          </svg>
          {t.label}
        </button>
      ))}
    </nav>
  );
}
