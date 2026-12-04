// Weight units. Hard rule 1 (CLAUDE.md): store kg at full precision, display 1 decimal,
// and keep the value + unit exactly as they were typed.

export const LB_TO_KG = 0.45359237; // exact, by international definition

export const lbToKg = (lb) => lb * LB_TO_KG;
export const kgToLb = (kg) => kg / LB_TO_KG;

/**
 * Parse what was typed into a weight or reps box.
 * Accepts "40", "37.5", "37,5" (a Spanish-locale phone keyboard gives a comma), "37." .
 * Returns null for empty or invalid input — an empty box is "not typed", never 0.
 */
export function parseNumber(text) {
  if (text === null || text === undefined) return null;
  const s = String(text).trim().replace(',', '.');
  if (s === '') return null;
  if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Turn a typed weight into the stored shape. unit is 'kg' or 'lb'. */
export function toStoredWeight(text, unit) {
  const value = parseNumber(text);
  if (value === null) return null;
  return {
    weightKg: unit === 'lb' ? lbToKg(value) : value,
    enteredValue: value,
    enteredUnit: unit,
  };
}

/** Round to 1 decimal for display and drop a trailing ".0": 40 → "40", 36.2873896 → "36.3". */
export function formatWeight(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '';
  return String(Math.round(n * 10) / 10);
}

/**
 * Show a stored set's weight in the unit the exercise is currently displayed in.
 * If it was typed in that same unit, show exactly what was typed (80 lb stays "80", not 79.99…).
 */
export function displayWeight(set, unit) {
  if (!set) return '';
  if (set.enteredUnit === unit && set.enteredValue !== undefined) return formatWeight(set.enteredValue);
  return formatWeight(unit === 'lb' ? kgToLb(set.weightKg) : set.weightKg);
}
