import { describe, expect, it } from 'vitest';
import { draftHasTyping, draftToSave, extraRoutine, itemHasTyping, newDraft, newItem, rowStatus } from './draft.js';

const routine = {
  id: 'upper-2', setsPerExercise: 2,
  exercises: [{ exerciseId: 'incline-db-press' }, { exerciseId: 'preacher-curl' }],
};
const units = { 'incline-db-press': 'kg', 'preacher-curl': 'lb' };
const unitOf = (id) => units[id] ?? 'kg';

describe('rowStatus', () => {
  it('classifies rows', () => {
    expect(rowStatus({ weight: '', reps: '' })).toBe('empty');
    expect(rowStatus({ weight: '40', reps: '6' })).toBe('complete');
    expect(rowStatus({ weight: '37,5', reps: '6' })).toBe('complete');
    expect(rowStatus({ weight: '40', reps: '' })).toBe('partial');
    expect(rowStatus({ weight: '', reps: '6' })).toBe('partial');
    expect(rowStatus({ weight: '4o', reps: '6' })).toBe('invalid');
    expect(rowStatus({ weight: '40', reps: '6.5' })).toBe('invalid'); // reps are whole numbers
    expect(rowStatus({ weight: '40', reps: '0' })).toBe('invalid');
  });
  it('allows 0 kg (e.g. bodyweight-only pull-ups: added weight 0)', () => {
    expect(rowStatus({ weight: '0', reps: '8' })).toBe('complete');
  });
});

describe('draftToSave', () => {
  it('a fresh draft (ghosts only) saves no sets — hard rule 2', () => {
    const { session, counts } = draftToSave(newDraft(routine, '2026-12-04'), unitOf);
    expect(session.sets).toEqual([]);
    expect(counts).toEqual({ complete: 0, partial: 0, invalid: 0 });
  });

  it('saves typed sets with set numbers, converts lb, counts skipped rows', () => {
    const d = newDraft(routine, '2026-12-04');
    d.items[0].sets[0] = { weight: '40', reps: '6' };
    d.items[0].sets[1] = { weight: '38', reps: '' }; // partial → skipped
    d.items[1].sets[1] = { weight: '85', reps: '8' }; // set 2 only, lb
    const { session, counts } = draftToSave(d, unitOf);
    expect(counts).toEqual({ complete: 2, partial: 1, invalid: 0 });
    expect(session).toMatchObject({ date: '2026-12-04', routineId: 'upper-2', type: 'cycle', swaps: [] });
    expect(session.sets[0]).toMatchObject({ exerciseId: 'incline-db-press', setNumber: 1, weightKg: 40, reps: 6, enteredUnit: 'kg' });
    expect(session.sets[1]).toMatchObject({ exerciseId: 'preacher-curl', setNumber: 2, reps: 8, enteredValue: 85, enteredUnit: 'lb' });
    expect(session.sets[1].weightKg).toBeCloseTo(38.5553515, 6); // 85 × 0.45359237
  });

  it('reads typed numbers in the unit currently shown (switching unit relabels, does not convert)', () => {
    const d = newDraft(routine, '2026-12-04');
    d.items[0].sets[0] = { weight: '80', reps: '8' };
    const asLb = draftToSave(d, () => 'lb').session.sets[0];
    expect(asLb.weightKg).toBeCloseTo(36.2873896, 6);
    expect(asLb.enteredValue).toBe(80);
  });

  it('records a swap and saves sets under the substitute', () => {
    const d = newDraft(routine, '2026-12-04');
    d.items[0] = { ...d.items[0], exerciseId: 'chest-press', sets: [{ weight: '90', reps: '8' }, { weight: '', reps: '' }] };
    const { session } = draftToSave(d, unitOf);
    expect(session.swaps).toEqual([{ originalExerciseId: 'incline-db-press', substituteExerciseId: 'chest-press', temporary: true }]);
    expect(session.sets[0].exerciseId).toBe('chest-press');
  });

  it('an extra workout saves as type extra with no routine and no swaps', () => {
    const d = newDraft(extraRoutine(2), '2026-12-04', 'extra');
    expect(d).toMatchObject({ type: 'extra', routineId: null, items: [] });
    d.items.push(newItem('preacher-curl', 2));
    d.items[0].sets[0] = { weight: '80', reps: '10' };
    const { session } = draftToSave(d, unitOf);
    expect(session).toMatchObject({ type: 'extra', routineId: null, swaps: [] });
    expect(session.sets).toHaveLength(1);
  });

  it('draftHasTyping', () => {
    const d = newDraft(routine, '2026-12-04');
    expect(draftHasTyping(d)).toBe(false);
    expect(draftHasTyping(null)).toBe(false);
    d.items[1].sets[0].weight = '80';
    expect(draftHasTyping(d)).toBe(true);
  });

  it('itemHasTyping', () => {
    const d = newDraft(routine, '2026-12-04');
    expect(itemHasTyping(d.items[0])).toBe(false);
    d.items[0].sets[1].reps = '5';
    expect(itemHasTyping(d.items[0])).toBe(true);
  });
});
