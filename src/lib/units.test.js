import { describe, expect, it } from 'vitest';
import { displayWeight, formatWeight, lbToKg, parseNumber, toStoredWeight } from './units.js';

describe('lb → kg (hard rule 1)', () => {
  it('SPEC example: 80 lb = 36.2874 kg, shown as 36.3', () => {
    // 80 × 0.45359237 = 36.2873896
    expect(lbToKg(80)).toBeCloseTo(36.2873896, 10);
    expect(formatWeight(lbToKg(80))).toBe('36.3');
  });

  it('keeps full precision plus the typed value and unit', () => {
    const w = toStoredWeight('80', 'lb');
    expect(w.weightKg).toBeCloseTo(36.2873896, 10);
    expect(w.enteredValue).toBe(80);
    expect(w.enteredUnit).toBe('lb');
  });

  it('kg input is stored unchanged', () => {
    expect(toStoredWeight('37.5', 'kg')).toEqual({ weightKg: 37.5, enteredValue: 37.5, enteredUnit: 'kg' });
  });
});

describe('parseNumber', () => {
  it('accepts a decimal comma from a Spanish keyboard', () => {
    expect(parseNumber('37,5')).toBe(37.5);
  });
  it('treats empty input as not typed (null), never 0', () => {
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('   ')).toBeNull();
    expect(parseNumber(undefined)).toBeNull();
  });
  it('rejects junk', () => {
    expect(parseNumber('abc')).toBeNull();
    expect(parseNumber('-5')).toBeNull();
    expect(parseNumber('1.2.3')).toBeNull();
  });
});

describe('display', () => {
  it('drops a trailing .0', () => {
    expect(formatWeight(40)).toBe('40');
    expect(formatWeight(46.6666)).toBe('46.7');
  });
  it('shows a lb-typed set as typed when viewed in lb, converted when viewed in kg', () => {
    const set = toStoredWeight('80', 'lb');
    expect(displayWeight(set, 'lb')).toBe('80');
    expect(displayWeight(set, 'kg')).toBe('36.3');
  });
  it('converts kg to lb for display: 40 kg = 88.18 lb → "88.2"', () => {
    expect(displayWeight({ weightKg: 40, enteredValue: 40, enteredUnit: 'kg' }, 'lb')).toBe('88.2');
  });
});
