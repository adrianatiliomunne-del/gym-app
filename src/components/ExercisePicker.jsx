import { useState } from 'react';
import Sheet from './Sheet.jsx';

/** Pick an exercise from the list, or type a name to add a new one. Used for Swap and for Extra workouts. */
export default function ExercisePicker({ title, note, exercises, excludeIds, onPick, onCreate, onClose }) {
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const options = exercises
    .filter((e) => !e.archived && !excludeIds.has(e.id))
    .filter((e) => !query || e.name.toLowerCase().includes(query))
    .sort((a, b) => a.name.localeCompare(b.name));
  const exact = exercises.some((e) => e.name.toLowerCase() === query);

  return (
    <Sheet title={title} onClose={onClose}>
      {note && <p className="sheet-note">{note}</p>}
      <input className="text-input" type="text" placeholder="Search or type a new exercise"
        aria-label="Search exercises" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      <div className="sheet-list">
        {query && !exact && (
          <button type="button" className="sheet-item add" onClick={() => onCreate(q)}>
            Add “{q.trim()}” as a new exercise
          </button>
        )}
        {options.map((e) => (
          <button type="button" key={e.id} className="sheet-item" onClick={() => onPick(e.id)}>{e.name}</button>
        ))}
        {options.length === 0 && !query && <p className="sheet-note">No other exercises yet.</p>}
      </div>
    </Sheet>
  );
}
