import { describe, expect, it } from 'vitest';
import { backupAge } from './backupAge.js';

const now = new Date(2026, 11, 20, 9, 0); // Dec 20, 2026, 9:00 local

describe('last backup line', () => {
  it('never backed up is stale', () => {
    expect(backupAge(null, now)).toEqual({ label: 'Last backup: never', stale: true });
    expect(backupAge('garbage', now).stale).toBe(true);
  });
  it('counts calendar days, not 24-hour blocks', () => {
    expect(backupAge(new Date(2026, 11, 20, 0, 5).toISOString(), now).label).toBe('Last backup: today');
    expect(backupAge(new Date(2026, 11, 19, 23, 50).toISOString(), now).label).toBe('Last backup: yesterday');
    expect(backupAge(new Date(2026, 11, 10, 12, 0).toISOString(), now)).toEqual({ label: 'Last backup: 10 days ago', stale: false });
  });
  it('turns stale at 14 days', () => {
    expect(backupAge(new Date(2026, 11, 7).toISOString(), now)).toEqual({ label: 'Last backup: 13 days ago', stale: false });
    expect(backupAge(new Date(2026, 11, 6).toISOString(), now)).toEqual({ label: 'Last backup: 14 days ago', stale: true });
  });
});
