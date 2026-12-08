import { describe, expect, it } from 'vitest';
import { formatClock, formatMinutes, workoutMinutes } from './duration.js';

describe('workout clock', () => {
  it('formats a running clock', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(38 * 60e3 + 12e3)).toBe('38:12');
    expect(formatClock(3725e3)).toBe('1:02:05');
    expect(formatClock(-5)).toBe('0:00');
  });

  it('works out minutes from start to finish', () => {
    expect(workoutMinutes({ startedAt: '2026-12-08T10:00:00Z', createdAt: '2026-12-08T10:52:20Z' })).toBe(52);
    expect(workoutMinutes({ startedAt: '2026-12-08T10:00:00Z', createdAt: '2026-12-08T10:00:10Z' })).toBe(1);
  });

  it('gives no duration for old workouts, bad times or overnight drafts', () => {
    expect(workoutMinutes({ createdAt: '2026-12-08T10:00:00Z' })).toBeNull();
    expect(workoutMinutes({ startedAt: 'x', createdAt: '2026-12-08T10:00:00Z' })).toBeNull();
    expect(workoutMinutes({ startedAt: '2026-12-08T11:00:00Z', createdAt: '2026-12-08T10:00:00Z' })).toBeNull();
    expect(workoutMinutes({ startedAt: '2026-12-07T20:00:00Z', createdAt: '2026-12-08T10:00:00Z' })).toBeNull();
  });

  it('formats minutes', () => {
    expect(formatMinutes(52)).toBe('52 min');
    expect(formatMinutes(75)).toBe('1 h 15 min');
    expect(formatMinutes(120)).toBe('2 h');
    expect(formatMinutes(null)).toBe('');
  });
});
