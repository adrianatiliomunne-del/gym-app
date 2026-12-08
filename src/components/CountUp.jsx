import { useEffect, useState } from 'react';

const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** A number that counts up from 0 to its value in about 0.7 s (shows the final value with Reduce Motion on). */
export default function CountUp({ value, format = String, ms = 700 }) {
  const [shown, setShown] = useState(() => (reduced() ? value : 0));
  useEffect(() => {
    if (reduced()) { setShown(value); return undefined; }
    let raf;
    const t0 = performance.now();
    const tick = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      const eased = 1 - (1 - k) ** 3;
      setShown(k === 1 ? value : value * eased);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return <>{format(Math.round(shown * 10) / 10)}</>;
}
