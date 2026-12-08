import { describe, expect, it } from 'vitest';
import routineJson from '../../routine.json';
import { openGymDB } from './db.js';
import { buildSeed, seedIfEmpty } from './seed.js';
import {
  addExercise, checkBackup, deleteSession, deleteSet, undoDelete, exportAll, restoreAll, getExerciseHistory, getGhostSets, getRoutine, getRoutineForDraft, getRoutinesInOrder, getWorkoutHistory,
  getSessionsInRange, loadDraft, saveDraft, saveSession, setExerciseUnit,
} from './repo.js';
import { toStoredWeight } from '../lib/units.js';

let n = 0;
async function freshDB() {
  const db = await openGymDB(`test-${++n}`); // separate in-memory database per test
  await seedIfEmpty(db, routineJson);
  return db;
}
const set = (exerciseId, setNumber, weight, reps, unit = 'kg') => ({
  exerciseId, setNumber, reps, ...toStoredWeight(String(weight), unit),
});

describe('routine.json import', () => {
  it('matches SPEC §7: 21 exercises, 4 routines, 26 slots', async () => {
    const db = await freshDB();
    expect(await db.count('exercises')).toBe(21);
    const routines = await db.getAll('routines');
    expect(routines).toHaveLength(4);
    expect(routines.reduce((t, r) => t + r.exercises.length, 0)).toBe(26);
  });

  it('keeps the special exercise rules', async () => {
    const db = await freshDB();
    expect((await db.get('exercises', 'weighted-pull-ups')).loadType).toBe('added_weight');
    expect((await db.get('exercises', 'single-leg-extension')).perSide).toBe(true);
    expect((await db.get('exercises', 'preacher-curl')).unit).toBe('lb');
    expect((await db.get('exercises', 'squat')).unit).toBe('kg');
  });

  it('never imports twice (cannot overwrite history)', async () => {
    const db = await freshDB();
    await setExerciseUnit(db, 'squat', 'lb');
    expect(await seedIfEmpty(db, routineJson)).toBe(false);
    expect(await db.count('exercises')).toBe(21);
    expect((await db.get('exercises', 'squat')).unit).toBe('lb');
  });

  it('rejects a routine that points at a missing exercise', () => {
    const bad = structuredClone(routineJson);
    bad.routines[0].exercises[0].exerciseId = 'nope';
    expect(() => buildSeed(bad)).toThrow(/unknown exercise/);
  });
});

describe('saving a workout (hard rule 2: only typed sets)', () => {
  it('drops untyped and half-typed sets', async () => {
    const db = await freshDB();
    const session = await saveSession(db, {
      date: '2026-12-04', routineId: 'upper-1', type: 'cycle',
      sets: [
        set('incline-db-press', 1, 40, 6),
        { exerciseId: 'incline-db-press', setNumber: 2, weightKg: 38, reps: null }, // reps missing
        { exerciseId: 't-bar', setNumber: 1, weightKg: null, reps: 8 }, // weight missing
      ],
    });
    const sets = await db.getAllFromIndex('sets', 'sessionId', session.id);
    expect(sets).toHaveLength(1);
    expect(sets[0]).toMatchObject({ exerciseId: 'incline-db-press', weightKg: 40, reps: 6 });
  });

  it('saves nothing when no set was typed', async () => {
    const db = await freshDB();
    const r = await saveSession(db, { date: '2026-12-04', routineId: 'upper-1', type: 'cycle', sets: [] });
    expect(r).toBeNull();
    expect(await db.count('sessions')).toBe(0);
  });

  it('stores lb input as kg with the original value kept', async () => {
    const db = await freshDB();
    const s = await saveSession(db, {
      date: '2026-12-04', routineId: 'upper-2', type: 'cycle', sets: [set('preacher-curl', 1, 85, 8, 'lb')],
    });
    const [saved] = await db.getAllFromIndex('sets', 'sessionId', s.id);
    expect(saved.weightKg).toBeCloseTo(85 * 0.45359237, 10); // 38.5553515
    expect(saved).toMatchObject({ enteredValue: 85, enteredUnit: 'lb' });
  });

  it('saves an extra workout with no routine', async () => {
    const db = await freshDB();
    const s = await saveSession(db, { date: '2026-12-02', routineId: 'upper-1', type: 'extra', sets: [set('preacher-curl', 1, 80, 8, 'lb')] });
    expect(s).toMatchObject({ type: 'extra', routineId: null });
  });
});

describe('ghost placeholders (SPEC §6)', () => {
  it('use routine.json lastSession before any history', async () => {
    const db = await freshDB();
    const ghosts = await getGhostSets(db, 'incline-db-press', await getRoutine(db, 'upper-1'));
    expect(ghosts.map((g) => [g.weightKg, g.reps, g.source])).toEqual([[40, 5, 'seed'], [38, 6, 'seed']]);
  });

  it('seed fallback is per routine slot (abductors differ between L1 and L2)', async () => {
    const db = await freshDB();
    expect((await getGhostSets(db, 'abductors', await getRoutine(db, 'lower-1')))[0].reps).toBe(13);
    expect((await getGhostSets(db, 'abductors', await getRoutine(db, 'lower-2')))[0].reps).toBe(14);
  });

  it('a swapped-in exercise from another routine still gets its seed ghosts', async () => {
    const db = await freshDB();
    // Chest flies is only in Upper 2 (75×7, 75×5) but is swapped into Upper 1.
    const ghosts = await getGhostSets(db, 'chest-flies', await getRoutine(db, 'upper-1'));
    expect(ghosts.map((g) => [g.weightKg, g.reps])).toEqual([[75, 7], [75, 5]]);
  });

  it('a brand-new exercise has no ghosts', async () => {
    const db = await freshDB();
    const ex = await addExercise(db, { name: 'Cable fly' });
    expect(await getGhostSets(db, ex.id, await getRoutine(db, 'upper-1'))).toEqual([null, null]);
  });

  it('use the most recent saved set from any day once history exists', async () => {
    const db = await freshDB();
    // Incline DB press logged on Upper 2, then shown on Upper 1: shared exercise, shared ghosts.
    await saveSession(db, { date: '2026-12-01', routineId: 'upper-1', type: 'cycle', sets: [set('incline-db-press', 1, 40, 6), set('incline-db-press', 2, 38, 7)] });
    await saveSession(db, { date: '2026-12-03', routineId: 'upper-2', type: 'cycle', sets: [set('incline-db-press', 1, 42, 5)] });
    const ghosts = await getGhostSets(db, 'incline-db-press', await getRoutine(db, 'upper-1'));
    expect(ghosts[0]).toMatchObject({ weightKg: 42, reps: 5, source: 'history' }); // Dec 3
    expect(ghosts[1]).toMatchObject({ weightKg: 38, reps: 7, source: 'history' }); // Dec 1: no set 2 on Dec 3
  });

  it('reading ghosts never writes anything', async () => {
    const db = await freshDB();
    await getGhostSets(db, 'squat', await getRoutine(db, 'lower-1'));
    expect(await db.count('sets')).toBe(0);
  });
});

describe('drafts and new exercises (step 3)', () => {
  it('a draft survives a reopen and is cleared in the same save', async () => {
    const db = await freshDB();
    const draft = { type: 'cycle', routineId: 'upper-1', date: '2026-12-04', items: [] };
    await saveDraft(db, draft);
    expect(await loadDraft(db)).toEqual(draft);
    await saveSession(db, { date: '2026-12-04', routineId: 'upper-1', type: 'cycle', sets: [set('t-bar', 1, 60, 8)] }, { clearDraft: true });
    expect(await loadDraft(db)).toBeNull();
  });

  it('keeps the draft if nothing was typed (save refused)', async () => {
    const db = await freshDB();
    await saveDraft(db, { items: [] });
    expect(await saveSession(db, { date: '2026-12-04', routineId: 'upper-1', type: 'cycle', sets: [] }, { clearDraft: true })).toBeNull();
    expect(await loadDraft(db)).not.toBeNull();
  });

  it('records a swap with the session', async () => {
    const db = await freshDB();
    const s = await saveSession(db, {
      date: '2026-12-04', routineId: 'upper-1', type: 'cycle',
      sets: [set('chest-press', 1, 90, 8)],
      swaps: [{ originalExerciseId: 't-bar', substituteExerciseId: 'chest-press' }],
    });
    const swaps = await db.getAllFromIndex('swaps', 'sessionId', s.id);
    expect(swaps).toEqual([expect.objectContaining({ originalExerciseId: 't-bar', substituteExerciseId: 'chest-press', temporary: true })]);
  });

  it('adds a new exercise linked as a variation, without duplicates', async () => {
    const db = await freshDB();
    const ex = await addExercise(db, { name: '  Smith  machine squat ', variationOf: 'squat' });
    expect(ex).toMatchObject({ id: 'smith-machine-squat', name: 'Smith machine squat', variationOf: 'squat', unit: 'kg' });
    expect((await addExercise(db, { name: 'smith machine SQUAT' })).id).toBe('smith-machine-squat');
    expect((await addExercise(db, { name: 'Squat' })).id).toBe('squat'); // existing seed exercise
    expect(await db.count('exercises')).toBe(22);
  });

  it('gives a fresh id when the slug is taken by a differently named exercise', async () => {
    const db = await freshDB();
    const ex = await addExercise(db, { name: 'T bar' }); // slugs to "t-bar", already used by "T-bar"
    expect(ex.id).toBe('t-bar-2');
  });
});

describe('routines tab (step 4)', () => {
  it('resolves the routine for a cycle draft and a stand-in for an extra draft', async () => {
    const db = await freshDB();
    expect((await getRoutineForDraft(db, { type: 'cycle', routineId: 'lower-2' })).name).toBe('Lower 2');
    expect(await getRoutineForDraft(db, { type: 'extra', routineId: null }))
      .toMatchObject({ id: null, name: 'Extra workout', setsPerExercise: 2, exercises: [] });
  });

  it('lists routines in Upper 1, Lower 1, Upper 2, Lower 2 order', async () => {
    const db = await freshDB();
    expect((await getRoutinesInOrder(db)).map((r) => r.name)).toEqual(['Upper 1', 'Lower 1', 'Upper 2', 'Lower 2']);
  });

  it('extra-workout ghosts fall back to the routine file', async () => {
    const db = await freshDB();
    const extra = await getRoutineForDraft(db, { type: 'extra', routineId: null });
    const ghosts = await getGhostSets(db, 'preacher-curl', extra);
    expect(ghosts[0]).toMatchObject({ enteredValue: 80, enteredUnit: 'lb', reps: 8, source: 'seed' });
  });
});

describe('previous workouts (Workout tab)', () => {
  it('lists workouts newest first with sets in the order logged, plus swaps', async () => {
    const db = await freshDB();
    await saveSession(db, { date: '2026-12-01', routineId: 'lower-1', type: 'cycle', sets: [set('squat', 1, 110, 5)] });
    await saveSession(db, {
      date: '2026-12-03', routineId: 'upper-1', type: 'cycle',
      sets: [set('incline-db-press', 1, 40, 6), set('incline-db-press', 2, 38, 7), set('chest-flies', 1, 75, 7)],
      swaps: [{ originalExerciseId: 'chest-press', substituteExerciseId: 'chest-flies' }],
    });
    await saveSession(db, { date: '2026-12-02', type: 'extra', sets: [set('preacher-curl', 1, 80, 8, 'lb')] });

    const h = await getWorkoutHistory(db);
    expect(h.map((x) => [x.session.date, x.session.type])).toEqual([
      ['2026-12-03', 'cycle'], ['2026-12-02', 'extra'], ['2026-12-01', 'cycle'],
    ]);
    expect(h[0].sets.map((s) => [s.exerciseId, s.setNumber])).toEqual([
      ['incline-db-press', 1], ['incline-db-press', 2], ['chest-flies', 1],
    ]);
    expect(h[0].swaps).toEqual([expect.objectContaining({ originalExerciseId: 'chest-press', substituteExerciseId: 'chest-flies' })]);
  });

  it('is empty before the first workout', async () => {
    const db = await freshDB();
    expect(await getWorkoutHistory(db)).toEqual([]);
  });
});

describe('history and export', () => {
  it('returns an exercise history oldest first', async () => {
    const db = await freshDB();
    await saveSession(db, { date: '2026-12-03', routineId: 'lower-1', type: 'cycle', sets: [set('squat', 1, 112.5, 5)] });
    await saveSession(db, { date: '2026-12-01', routineId: 'lower-1', type: 'cycle', sets: [set('squat', 1, 110, 5)] });
    const h = await getExerciseHistory(db, 'squat');
    expect(h.map((x) => x.session.date)).toEqual(['2026-12-01', '2026-12-03']);
  });

  it('finds sessions in a date range (calendar)', async () => {
    const db = await freshDB();
    await saveSession(db, { date: '2026-11-30', routineId: 'upper-1', type: 'cycle', sets: [set('t-bar', 1, 60, 8)] });
    await saveSession(db, { date: '2026-12-02', routineId: 'lower-1', type: 'cycle', sets: [set('squat', 1, 110, 5)] });
    const dec = await getSessionsInRange(db, '2026-12-01', '2026-12-31');
    expect(dec.map((s) => s.date)).toEqual(['2026-12-02']);
  });

  it('deletes one workout with its sets and swaps, leaving the others', async () => {
    const db = await freshDB();
    const keep = await saveSession(db, { date: '2026-12-01', routineId: 'upper-1', type: 'cycle', sets: [set('t-bar', 1, 60, 8)] });
    const gone = await saveSession(db, {
      date: '2026-12-04', routineId: 'upper-1', type: 'cycle',
      sets: [set('incline-db-press', 1, 40, 5), set('incline-db-press', 2, 38, 6), set('chest-press', 1, 90, 8)],
      swaps: [{ originalExerciseId: 't-bar', substituteExerciseId: 'chest-press' }],
    });
    expect(await deleteSession(db, gone.id)).toBe(true);
    expect((await db.getAll('sessions')).map((s) => s.id)).toEqual([keep.id]);
    expect(await db.getAll('sets')).toHaveLength(1);
    expect(await db.getAll('swaps')).toHaveLength(0);
    expect(await db.getAll('exercises')).toHaveLength(21); // exercises are never deleted
    expect(await getExerciseHistory(db, 'incline-db-press')).toEqual([]);
  });

  it('after a delete, ghosts fall back to the previous time (or routine.json)', async () => {
    const db = await freshDB();
    const r = await getRoutine(db, 'upper-1');
    const before = await getGhostSets(db, 'incline-db-press', r);
    const s = await saveSession(db, { date: '2026-12-04', routineId: 'upper-1', type: 'cycle', sets: [set('incline-db-press', 1, 99, 9)] });
    await deleteSession(db, s.id);
    expect(await getGhostSets(db, 'incline-db-press', r)).toEqual(before);
  });

  it('deleting an unknown id changes nothing', async () => {
    const db = await freshDB();
    await saveSession(db, { date: '2026-12-01', routineId: 'upper-1', type: 'cycle', sets: [set('t-bar', 1, 60, 8)] });
    expect(await deleteSession(db, 'nope')).toBe(false);
    expect(await db.getAll('sets')).toHaveLength(1);
  });

  it('exports every store', async () => {
    const db = await freshDB();
    await saveSession(db, { date: '2026-12-04', routineId: 'upper-1', type: 'cycle', sets: [set('t-bar', 1, 60, 8)] });
    const dump = await exportAll(db);
    expect(dump.exercises).toHaveLength(21);
    expect(dump.sessions).toHaveLength(1);
    expect(dump.sets).toHaveLength(1);
    expect(dump.meta.find((m) => m.key === 'cycleOrder').value).toEqual(['upper-1', 'lower-1', 'upper-2', 'lower-2']);
  });
});

describe('restore from backup', () => {
  // A backup as it travels: JSON text, so dates/numbers go through the same round trip as a real file.
  const asFile = async (db) => JSON.parse(JSON.stringify(await exportAll(db)));

  it('a backup restored into another phone gives back exactly the same data', async () => {
    const a = await freshDB();
    await saveSession(a, { date: '2026-12-01', routineId: 'upper-2', type: 'cycle', sets: [set('preacher-curl', 1, 80, 10, 'lb')] });
    await saveSession(a, {
      date: '2026-12-04', routineId: 'upper-1', type: 'cycle', sets: [set('chest-press', 1, 90, 8)],
      swaps: [{ originalExerciseId: 't-bar', substituteExerciseId: 'chest-press' }],
    });
    await addExercise(a, { name: 'Cable fly' });
    await setExerciseUnit(a, 'squat', 'lb');
    const file = await asFile(a);

    const b = await freshDB();
    await saveSession(b, { date: '2026-11-20', routineId: 'lower-1', type: 'cycle', sets: [set('squat', 1, 100, 5)] }); // replaced
    expect(await restoreAll(b, file)).toEqual({ sessions: 2, sets: 2, exportedAt: file.exportedAt });

    const after = await asFile(b);
    for (const name of ['exercises', 'routines', 'sessions', 'sets', 'swaps', 'meta']) {
      const byKey = (x, y) => String(x.id ?? x.key).localeCompare(String(y.id ?? y.key));
      expect(after[name].sort(byKey)).toEqual(file[name].sort(byKey));
    }
    const [curl] = (await getExerciseHistory(b, 'preacher-curl'))[0].sets;
    expect(curl.weightKg).toBe(80 * 0.45359237); // full precision survives the file
    expect(curl).toMatchObject({ enteredValue: 80, enteredUnit: 'lb' });
  });

  it('refuses files that are not a good backup, and changes nothing', async () => {
    const db = await freshDB();
    await saveSession(db, { date: '2026-12-04', routineId: 'upper-1', type: 'cycle', sets: [set('t-bar', 1, 60, 8)] });
    const good = await asFile(db);
    const before = await asFile(db);

    const cases = [
      [null, "isn't a backup"],
      [{ hello: 1 }, "isn't a backup"],
      [{ ...good, dbVersion: 99 }, 'newer version'],
      [{ ...good, sets: undefined }, 'missing sets'],
      [{ ...good, sets: [...good.sets, { ...good.sets[0], id: 'x', reps: 0 }] }, 'sets'],
      [{ ...good, sets: [{ ...good.sets[0], sessionId: 'nope' }] }, 'sets'],
      [{ ...good, sessions: [{ ...good.sessions[0], date: '4/12/2026' }] }, 'workouts'],
      [{ ...good, meta: good.meta.filter((m) => m.key !== 'seed') }, 'settings'],
    ];
    for (const [dump, why] of cases) {
      const check = checkBackup(dump);
      expect(check.ok).toBe(false);
      expect(check.error).toContain(why);
      await expect(restoreAll(db, dump)).rejects.toThrow();
    }
    const now = await asFile(db);
    expect({ ...now, exportedAt: 0 }).toEqual({ ...before, exportedAt: 0 });
  });

  it('summarises a good backup before restoring', async () => {
    const db = await freshDB();
    await saveSession(db, { date: '2026-12-04', routineId: 'upper-1', type: 'cycle', sets: [set('t-bar', 1, 60, 8), set('t-bar', 2, 60, 7)] });
    const check = checkBackup(await asFile(db));
    expect(check).toMatchObject({ ok: true, summary: { sessions: 1, sets: 2 } });
  });
});

describe('delete one set and the workout clock (8 Dec 2026)', () => {
  const upper = (extra = {}) => ({
    date: '2026-12-03', routineId: 'upper-1', type: 'cycle',
    sets: [set('incline-db-press', 1, 40, 6), set('incline-db-press', 2, 38, 7), set('chest-flies', 1, 75, 7)],
    swaps: [{ originalExerciseId: 'chest-press', substituteExerciseId: 'chest-flies' }],
    ...extra,
  });

  it('deletes one set and keeps the rest of the workout', async () => {
    const db = await freshDB();
    await saveSession(db, upper());
    const [{ sets }] = await getWorkoutHistory(db);
    await deleteSet(db, sets[1].id);
    const [after] = await getWorkoutHistory(db);
    expect(after.sets.map((s) => [s.exerciseId, s.setNumber])).toEqual([['incline-db-press', 1], ['chest-flies', 1]]);
    expect(after.swaps).toHaveLength(1);
  });

  it("drops the swap when the swapped exercise's last set goes, and Undo brings both back", async () => {
    const db = await freshDB();
    await saveSession(db, upper());
    const [{ sets }] = await getWorkoutHistory(db);
    const snap = await deleteSet(db, sets[2].id);
    expect((await getWorkoutHistory(db))[0].swaps).toEqual([]);
    await undoDelete(db, snap);
    const [back] = await getWorkoutHistory(db);
    expect(back.sets).toHaveLength(3);
    expect(back.swaps).toHaveLength(1);
  });

  it("deletes the whole workout with its last set, and Undo restores it", async () => {
    const db = await freshDB();
    await saveSession(db, { date: '2026-12-01', routineId: 'lower-1', type: 'cycle', sets: [set('squat', 1, 110, 5)] });
    const [{ sets }] = await getWorkoutHistory(db);
    const snap = await deleteSet(db, sets[0].id);
    expect(await getWorkoutHistory(db)).toEqual([]);
    await undoDelete(db, snap);
    expect((await getWorkoutHistory(db))[0].sets).toHaveLength(1);
    expect(await deleteSet(db, 'nope')).toBeNull();
  });

  it('keeps the start time so the duration can be shown, and ignores a bad one', async () => {
    const db = await freshDB();
    const startedAt = new Date(Date.now() - 50 * 60e3).toISOString();
    const s1 = await saveSession(db, upper({ startedAt }));
    expect(s1.startedAt).toBe(startedAt);
    const s2 = await saveSession(db, upper({ startedAt: 'garbage' }));
    expect(s2.startedAt).toBeUndefined();
  });
});
