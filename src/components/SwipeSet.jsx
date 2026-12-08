import { useRef, useState } from 'react';

const OPEN = -88; // px: width of the red Delete button

/**
 * One saved set. Swipe left to show Delete (or tap the row: same result, also works with a mouse
 * or keyboard). Tapping Delete deletes right away; the screen then offers Undo for a few seconds.
 */
export default function SwipeSet({ label, value, onDelete }) {
  const [x, setX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef(null);
  const moved = useRef(false);

  const down = (e) => {
    start.current = { px: e.clientX, py: e.clientY, x };
    moved.current = false;
  };
  const move = (e) => {
    if (!start.current) return;
    const dx = e.clientX - start.current.px;
    const dy = e.clientY - start.current.py;
    if (!moved.current && Math.abs(dx) < 8) return;
    if (!moved.current && Math.abs(dy) > Math.abs(dx)) { start.current = null; return; } // a scroll, not a swipe
    moved.current = true;
    setDragging(true);
    setX(Math.min(0, Math.max(OPEN - 20, start.current.x + dx)));
  };
  const up = () => {
    if (!start.current) return;
    start.current = null;
    setDragging(false);
    if (moved.current) setX((v) => (v < OPEN / 2 ? OPEN : 0));
  };
  const click = () => {
    if (moved.current) { moved.current = false; return; } // end of a swipe, not a tap
    setX((v) => (v === 0 ? OPEN : 0));
  };
  const isOpen = x === OPEN;

  return (
    <div className="swipe">
      <button type="button" className="swipe-delete" tabIndex={isOpen ? 0 : -1} aria-hidden={!isOpen}
        onClick={() => { setX(0); onDelete(); }}>
        Delete
      </button>
      <button type="button" className={`swipe-row${dragging ? ' dragging' : ''}`} style={{ transform: `translateX(${x}px)` }}
        aria-label={`${label}, ${value}. ${isOpen ? 'Tap to hide Delete' : 'Tap to show Delete'}`}
        aria-expanded={isOpen}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={click}>
        <span className="set-n">{label}</span>
        <span className="set-v">{value}</span>
      </button>
    </div>
  );
}
