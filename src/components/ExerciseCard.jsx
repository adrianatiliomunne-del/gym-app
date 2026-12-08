import { useEffect, useRef } from 'react';
import { rowStatus } from '../lib/draft.js';
import { displayWeight } from '../lib/units.js';

/** One exercise on the Workout screen: name, ⋯ menu, stacked set rows (design/Main.dc.html). */
export default function ExerciseCard({
  item, name, originalName, unit, ghosts, menuOpen,
  onToggleMenu, onCloseMenu, onChange, onSwap, onUndoSwap, onRemove, onUnit,
}) {
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) onCloseMenu();
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [menuOpen, onCloseMenu]);

  const swapped = item.exerciseId !== item.slotExerciseId;

  return (
    <div className="card">
      <div className="card-head">
        <div>
          <span className="card-name">{name}</span>
          {swapped && <div className="card-sub">Swapped · replaces {originalName}</div>}
        </div>
        <div ref={menuRef} className="menu-anchor">
          <button type="button" className="icon-btn" aria-label={`${name} options`}
            aria-haspopup="menu" aria-expanded={menuOpen} onClick={onToggleMenu}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" />
            </svg>
          </button>
          {menuOpen && (
            <div role="menu" className="menu">
              {onSwap && <button role="menuitem" type="button" onClick={onSwap}>Swap exercise</button>}
              {onSwap && swapped && <button role="menuitem" type="button" onClick={onUndoSwap}>Undo swap</button>}
              {onRemove && <button role="menuitem" type="button" onClick={onRemove}>Remove exercise</button>}
              <div className="menu-divider" />
              <button role="menuitem" type="button" onClick={() => onUnit('kg')}>Unit: kg{unit === 'kg' ? ' ✓' : ''}</button>
              <button role="menuitem" type="button" onClick={() => onUnit('lb')}>Unit: lb{unit === 'lb' ? ' ✓' : ''}</button>
            </div>
          )}
        </div>
      </div>

      <div className="set-rows">
        {item.sets.map((row, i) => {
          const ghost = ghosts?.[i];
          const status = rowStatus(row);
          const n = i + 1;
          return (
            <div className={`set-row${status === 'complete' ? ' done' : ''}`} key={i}>
              <span className="set-label">Set {n}</span>
              <input
                className={`num num-w${status === 'invalid' && row.weight && !isWeightOk(row.weight) ? ' bad' : ''}`}
                type="text" inputMode="decimal" enterKeyHint="next" autoComplete="off"
                aria-label={`${name} set ${n} weight in ${unit}`}
                placeholder={displayWeight(ghost, unit)}
                value={row.weight}
                onChange={(e) => onChange(i, 'weight', e.target.value)}
              />
              <span className="set-unit">{unit} ×</span>
              <input
                className={`num num-r${status === 'invalid' && row.reps && !isRepsOk(row.reps) ? ' bad' : ''}`}
                type="text" inputMode="numeric" enterKeyHint="next" autoComplete="off"
                aria-label={`${name} set ${n} reps`}
                placeholder={ghost ? String(ghost.reps) : ''}
                value={row.reps}
                onChange={(e) => onChange(i, 'reps', e.target.value)}
              />
              <span className="set-unit">reps</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const isWeightOk = (w) => rowStatus({ weight: w, reps: '' }) !== 'invalid';
const isRepsOk = (r) => rowStatus({ weight: '', reps: r }) !== 'invalid';
