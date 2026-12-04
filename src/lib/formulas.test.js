import { describe, expect, it } from 'vitest';
import { epley, sessionE1RM, topSetWeight } from './formulas.js';

describe('Epley Est. 1RM (hard rule 4)', () => {
  it('SPEC example: 40 kg × 5 → 46.7 kg', () => {
    // 40 × (1 + 5/30) = 40 × 1.16667 = 46.667
    expect(epley(40, 5)).toBeCloseTo(46.6667, 4);
  });
  it('single rep = the weight itself', () => {
    expect(epley(100, 1)).toBe(100);
  });
  it('invalid reps give null', () => {
    expect(epley(40, 0)).toBeNull();
  });
});

describe('per-session values', () => {
  // Incline DB press seed: 40×5 and 38×6
  const sets = [
    { weightKg: 40, reps: 5 }, // 46.667
    { weightKg: 38, reps: 6 }, // 38 × 1.2 = 45.6
  ];
  it('Est. 1RM uses the best set, not set 1', () => {
    expect(sessionE1RM(sets)).toBeCloseTo(46.6667, 4);
    // best set can be set 2: 35×10 = 46.667 vs 40×3 = 44.0
    expect(sessionE1RM([{ weightKg: 40, reps: 3 }, { weightKg: 35, reps: 10 }])).toBeCloseTo(46.6667, 4);
  });
  it('top set weight = heaviest weight', () => {
    expect(topSetWeight(sets)).toBe(40);
  });
  it('no sets → null', () => {
    expect(sessionE1RM([])).toBeNull();
    expect(topSetWeight([])).toBeNull();
  });
});
