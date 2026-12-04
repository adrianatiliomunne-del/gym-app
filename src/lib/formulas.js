// Progress formulas. Hard rule 4 (CLAUDE.md) and SPEC.md section 6.
// Every function here takes REAL saved sets only. Carried-forward swap-day points
// (hard rule 3) are made later for display and must never be passed in.

/**
 * Epley estimated one-rep max: weight × (1 + reps ÷ 30).
 * 40 kg × 5 → 40 × (1 + 5/30) = 40 × 1.1667 = 46.67 kg.
 * Single rep: the weight itself (SPEC §6 proposal; plain Epley would give w × 1.033).
 */
export function epley(weightKg, reps) {
  if (!Number.isFinite(weightKg) || !Number.isFinite(reps) || reps < 1) return null;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}

/** Est. 1RM for a session = the best set's Epley value. null if no valid sets. */
export function sessionE1RM(sets) {
  let best = null;
  for (const s of sets) {
    const v = epley(s.weightKg, s.reps);
    if (v !== null && (best === null || v > best)) best = v;
  }
  return best;
}

/** Top set weight for a session = heaviest weight lifted. null if no sets. */
export function topSetWeight(sets) {
  let top = null;
  for (const s of sets) {
    if (Number.isFinite(s.weightKg) && (top === null || s.weightKg > top)) top = s.weightKg;
  }
  return top;
}
