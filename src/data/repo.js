// Read/write functions the screens use. Every function takes the open db as first argument.
import { DB_VERSION, STORES } from './db.js';
import { compareSessions } from '../lib/cycle.js';
import { extraRoutine } from '../lib/draft.js';

const newId = () => crypto.randomUUID();

export const getExercises = (db) => db.getAll('exercises');
export const getRoutines = (db) => db.getAll('routines');
export const getRoutine = (db, id) => db.get('routines', id);

/**
 * Display order of the routines (Upper 1, Lower 1, Upper 2, Lower 2), from routine.json's cycleOrder.
 * Used only to sort lists — there is no "Next up" tracking (removed 4 Dec 2026).
 */
export async function getCycleOrder(db) {
  return (await db.get('meta', 'cycleOrder'))?.value ?? [];
}

/** All routines in display order. */
export async function getRoutinesInOrder(db) {
  const [routines, order] = await Promise.all([getRoutines(db), getCycleOrder(db)]);
  const rank = (id) => (order.includes(id) ? order.indexOf(id) : order.length);
  return routines.sort((a, b) => rank(a.id) - rank(b.id));
}

/** Per-exercise display unit ('kg' | 'lb'), set from the exercise's ⋯ menu. */
export async function setExerciseUnit(db, exerciseId, unit) {
  if (unit !== 'kg' && unit !== 'lb') throw new Error(`Unknown unit "${unit}"`);
  const tx = db.transaction('exercises', 'readwrite');
  const ex = await tx.store.get(exerciseId);
  if (!ex) throw new Error(`Unknown exercise "${exerciseId}"`);
  await tx.store.put({ ...ex, unit });
  await tx.done;
}

/**
 * Add an exercise (e.g. a substitute picked during a swap). If one with the same name
 * (any capitalisation) exists, that one is returned instead of making a duplicate.
 */
export async function addExercise(db, { name, variationOf = null, unit = 'kg' }) {
  const clean = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (!clean) throw new Error('Exercise name is empty');
  const all = await db.getAll('exercises');
  const dup = all.find((e) => e.name.toLowerCase() === clean.toLowerCase());
  if (dup) return dup;
  const base = slugify(clean) || 'exercise';
  const ids = new Set(all.map((e) => e.id));
  let id = base;
  for (let i = 2; ids.has(id); i++) id = `${base}-${i}`;
  const ex = { id, name: clean, archived: false, loadType: 'standard', perSide: false, variationOf, unit };
  await db.add('exercises', ex);
  return ex;
}

const slugify = (s) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The routine a draft belongs to; extra workouts get a stand-in with no fixed exercises. */
export async function getRoutineForDraft(db, draft) {
  if (draft.type === 'extra') {
    const any = (await db.getAll('routines'))[0];
    return extraRoutine(any?.setsPerExercise ?? 2);
  }
  return getRoutine(db, draft.routineId);
}

/** In-progress workout, kept so a reload or a killed browser tab loses nothing. */
export async function loadDraft(db) {
  return (await db.get('meta', 'draft'))?.value ?? null;
}
export async function saveDraft(db, draft) {
  await db.put('meta', { key: 'draft', value: draft });
}
export async function clearDraft(db) {
  await db.delete('meta', 'draft');
}

/** A set counts only if the user typed both a weight and a whole number of reps (hard rule 2). */
export function isCompleteSet(s) {
  return (
    s != null &&
    Number.isFinite(s.weightKg) && s.weightKg >= 0 &&
    Number.isInteger(s.reps) && s.reps >= 1
  );
}

/**
 * Save a finished workout in one transaction (all or nothing).
 * sets: [{exerciseId, setNumber, weightKg, reps, enteredValue, enteredUnit}] — incomplete sets are dropped.
 * Returns the saved session, or null if no complete set was entered (nothing is saved).
 */
export async function saveSession(db, { date, routineId = null, type, sets, swaps = [], startedAt = null }, { clearDraft = false } = {}) {
  if (type !== 'cycle' && type !== 'extra') throw new Error(`Unknown session type "${type}"`);
  if (type === 'cycle' && !routineId) throw new Error('A cycle session needs a routineId');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Bad date "${date}"`);

  const kept = sets.filter(isCompleteSet);
  if (kept.length === 0) return null;

  const session = {
    id: newId(),
    date,
    createdAt: new Date().toISOString(),
    routineId: type === 'extra' ? null : routineId,
    type,
  };
  // Workout clock (8 Dec 2026): when Finish is pressed, createdAt is the end time.
  if (startedAt && !Number.isNaN(Date.parse(startedAt)) && Date.parse(startedAt) <= Date.parse(session.createdAt)) {
    session.startedAt = startedAt;
  }
  // The draft is deleted in the SAME transaction, so a crash can't leave a saved
  // workout plus its draft (which would let it be saved twice).
  const tx = db.transaction(['sessions', 'sets', 'swaps', 'meta'], 'readwrite');
  if (clearDraft) tx.objectStore('meta').delete('draft');
  tx.objectStore('sessions').put(session);
  kept.forEach((s, position) => {
    tx.objectStore('sets').put({
      id: newId(),
      sessionId: session.id,
      position, // order logged on screen, so history can show exercises in the order done
      exerciseId: s.exerciseId,
      setNumber: s.setNumber,
      weightKg: s.weightKg,
      reps: s.reps,
      enteredValue: s.enteredValue ?? s.weightKg,
      enteredUnit: s.enteredUnit ?? 'kg',
    });
  });
  for (const w of swaps) {
    tx.objectStore('swaps').put({
      id: newId(),
      sessionId: session.id,
      originalExerciseId: w.originalExerciseId,
      substituteExerciseId: w.substituteExerciseId,
      temporary: w.temporary !== false,
    });
  }
  await tx.done;
  return session;
}

/**
 * Delete one saved workout: the session, its sets and its swaps, in one transaction (all or nothing).
 * Exercises are kept (they may be used elsewhere). Returns true if something was deleted.
 * The screens always ask first (hard rule 7).
 */
export async function deleteSession(db, sessionId) {
  const tx = db.transaction(['sessions', 'sets', 'swaps'], 'readwrite');
  const session = await tx.objectStore('sessions').get(sessionId);
  if (!session) {
    await tx.done;
    return false;
  }
  const [setKeys, swapKeys] = await Promise.all([
    tx.objectStore('sets').index('sessionId').getAllKeys(sessionId),
    tx.objectStore('swaps').index('sessionId').getAllKeys(sessionId),
  ]);
  await Promise.all([
    tx.objectStore('sessions').delete(sessionId),
    ...setKeys.map((k) => tx.objectStore('sets').delete(k)),
    ...swapKeys.map((k) => tx.objectStore('swaps').delete(k)),
  ]);
  await tx.done;
  return true;
}

/**
 * Delete ONE saved set (8 Dec 2026: "delete maybe a set on a given day"), in one transaction.
 * If it was the exercise's last set that day, that exercise's swap record goes too; if it was the
 * workout's last set, the whole workout goes. Returns a snapshot for undoDelete(), or null if not found.
 */
export async function deleteSet(db, setId) {
  const tx = db.transaction(['sessions', 'sets', 'swaps'], 'readwrite');
  const sets = tx.objectStore('sets');
  const set = await sets.get(setId);
  if (!set) {
    await tx.done;
    return null;
  }
  const rest = (await sets.index('sessionId').getAll(set.sessionId)).filter((x) => x.id !== setId);
  const allSwaps = await tx.objectStore('swaps').index('sessionId').getAll(set.sessionId);
  const sessionGone = rest.length === 0;
  const exerciseGone = !rest.some((x) => x.exerciseId === set.exerciseId);
  const swaps = sessionGone ? allSwaps : exerciseGone ? allSwaps.filter((w) => w.substituteExerciseId === set.exerciseId) : [];
  const session = sessionGone ? await tx.objectStore('sessions').get(set.sessionId) : null;
  await Promise.all([
    sets.delete(setId),
    ...swaps.map((w) => tx.objectStore('swaps').delete(w.id)),
    ...(sessionGone ? [tx.objectStore('sessions').delete(set.sessionId)] : []),
  ]);
  await tx.done;
  return { set, swaps, session };
}

/** Put back what deleteSet() removed (the Undo button). */
export async function undoDelete(db, snapshot) {
  if (!snapshot) return;
  const tx = db.transaction(['sessions', 'sets', 'swaps'], 'readwrite');
  if (snapshot.session) tx.objectStore('sessions').put(snapshot.session);
  tx.objectStore('sets').put(snapshot.set);
  for (const w of snapshot.swaps) tx.objectStore('swaps').put(w);
  await tx.done;
}

/** Sessions with date between from and to (inclusive, 'YYYY-MM-DD'), oldest first. */
export async function getSessionsInRange(db, from, to) {
  const list = await db.getAllFromIndex('sessions', 'date', IDBKeyRange.bound(from, to));
  return list.sort(compareSessions);
}

/**
 * Saved workouts, newest first: [{session, sets, swaps}]. Sets sorted in the order they were
 * logged (exercise by exercise, set 1 then set 2). Real saved sets only.
 */
export async function getWorkoutHistory(db) {
  const [sessions, sets, swaps] = await Promise.all([db.getAll('sessions'), db.getAll('sets'), db.getAll('swaps')]);
  const group = (list) => {
    const m = new Map();
    for (const x of list) {
      if (!m.has(x.sessionId)) m.set(x.sessionId, []);
      m.get(x.sessionId).push(x);
    }
    return m;
  };
  const setsBy = group(sets);
  const swapsBy = group(swaps);
  return sessions
    .sort(compareSessions)
    .reverse()
    .map((session) => ({
      session,
      sets: (setsBy.get(session.id) ?? []).sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.setNumber - b.setNumber),
      swaps: swapsBy.get(session.id) ?? [],
    }));
}

/** Sessions in which this exercise was swapped out for another (for carried-forward chart points). */
export async function getSwappedOutSessions(db, exerciseId) {
  const swaps = (await db.getAll('swaps')).filter((w) => w.originalExerciseId === exerciseId);
  const sessions = await Promise.all([...new Set(swaps.map((w) => w.sessionId))].map((id) => db.get('sessions', id)));
  return sessions.filter(Boolean);
}

/** Ids of exercises with at least one saved set, most recently trained first. */
export async function getTrainedExerciseIds(db) {
  const history = await getWorkoutHistory(db); // newest first
  const ids = [];
  for (const { sets } of history) for (const s of sets) if (!ids.includes(s.exerciseId)) ids.push(s.exerciseId);
  return ids;
}

/** Every session that has sets for this exercise, oldest first: [{session, sets}]. Real sets only. */
export async function getExerciseHistory(db, exerciseId) {
  const sets = await db.getAllFromIndex('sets', 'exerciseId', exerciseId);
  const bySession = new Map();
  for (const s of sets) {
    if (!bySession.has(s.sessionId)) bySession.set(s.sessionId, []);
    bySession.get(s.sessionId).push(s);
  }
  const sessions = await Promise.all([...bySession.keys()].map((id) => db.get('sessions', id)));
  return sessions
    .filter(Boolean)
    .sort(compareSessions)
    .map((session) => ({
      session,
      sets: bySession.get(session.id).sort((a, b) => a.setNumber - b.setNumber),
    }));
}

/**
 * Ghost placeholders for one exercise (SPEC §6): for each set number, the most recent saved set
 * for that exercise from any day. Before any history, fall back to routine.json's lastSession
 * for this routine slot. Display only — never saved (hard rule 2).
 * Returns an array indexed by setNumber - 1: {weightKg, reps, enteredValue, enteredUnit, source} | null.
 */
export async function getGhostSets(db, exerciseId, routine = null, setsPerExercise = 2) {
  const history = await getExerciseHistory(db, exerciseId);
  // Seed from this routine's slot; if this routine doesn't have the exercise (a swap-in),
  // use the first routine in cycle order that does.
  let seed = routine?.exercises.find((slot) => slot.exerciseId === exerciseId)?.seedLastSession;
  if (!seed) {
    const [all, order] = await Promise.all([db.getAll('routines'), getCycleOrder(db)]);
    all.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    seed = all.flatMap((r) => r.exercises).find((slot) => slot.exerciseId === exerciseId)?.seedLastSession;
  }
  seed ??= [];
  const ghosts = [];
  for (let n = 1; n <= setsPerExercise; n++) {
    let found = null;
    for (let i = history.length - 1; i >= 0 && !found; i--) {
      found = history[i].sets.find((s) => s.setNumber === n) ?? null;
    }
    if (found) {
      ghosts.push({ ...pick(found), source: 'history' });
    } else if (seed[n - 1]) {
      ghosts.push({ ...pick(seed[n - 1]), source: 'seed' });
    } else {
      ghosts.push(null);
    }
  }
  return ghosts;
}

function pick(s) {
  return {
    weightKg: s.weightKg,
    reps: s.reps,
    enteredValue: s.enteredValue ?? s.weightKg,
    enteredUnit: s.enteredUnit ?? 'kg',
  };
}

/** Full JSON backup of every store (hard rule 7). Downloaded from Progress → Your data. */
export async function exportAll(db) {
  const out = { app: 'gym-app', dbVersion: db.version, exportedAt: new Date().toISOString() };
  for (const name of STORES) out[name] = await db.getAll(name);
  return out;
}

/** When a JSON backup was last downloaded (ISO string) or null. Excel files don't count: they can't be restored. */
export async function getLastBackup(db) {
  return (await db.get('meta', 'lastBackupAt'))?.value ?? null;
}
export async function markBackedUp(db, when = new Date()) {
  await db.put('meta', { key: 'lastBackupAt', value: when.toISOString() });
}

/**
 * Check a parsed backup file before restoring it. Never throws.
 * Returns {ok: true, summary: {sessions, sets, exportedAt}} or {ok: false, error: 'why, in plain words'}.
 */
export function checkBackup(dump) {
  const fail = (error) => ({ ok: false, error });
  if (!dump || typeof dump !== 'object' || dump.app !== 'gym-app') return fail("This isn't a backup from this app.");
  if (!Number.isInteger(dump.dbVersion) || dump.dbVersion < 1) return fail('The backup file is damaged (no version).');
  // A backup from a newer app version may hold data this version doesn't understand.
  if (dump.dbVersion > DB_VERSION) return fail('This backup is from a newer version of the app. Open the app online to update it, then try again.');
  for (const name of STORES) if (!Array.isArray(dump[name])) return fail(`The backup file is damaged (missing ${name}).`);

  const str = (v) => typeof v === 'string' && v.length > 0;
  const bad = (name, ok) => dump[name].some((r) => !r || typeof r !== 'object' || !ok(r));
  if (dump.exercises.length === 0 || bad('exercises', (r) => str(r.id) && str(r.name))) return fail('The backup file is damaged (exercises).');
  if (bad('routines', (r) => str(r.id) && Array.isArray(r.exercises))) return fail('The backup file is damaged (routines).');
  if (bad('sessions', (r) => str(r.id) && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && (r.type === 'cycle' || r.type === 'extra'))) {
    return fail('The backup file is damaged (workouts).');
  }
  const sessionIds = new Set(dump.sessions.map((s) => s.id));
  if (bad('sets', (r) => str(r.id) && sessionIds.has(r.sessionId) && str(r.exerciseId) && isCompleteSet(r) && Number.isInteger(r.setNumber))) {
    return fail('The backup file is damaged (sets).');
  }
  if (bad('swaps', (r) => str(r.id) && sessionIds.has(r.sessionId))) return fail('The backup file is damaged (swaps).');
  if (bad('meta', (r) => str(r.key))) return fail('The backup file is damaged (settings).');
  // Without the seed marker the app would import routine.json again on next start.
  if (!dump.meta.some((m) => m.key === 'seed')) return fail('The backup file is damaged (settings).');

  return { ok: true, summary: { sessions: dump.sessions.length, sets: dump.sets.length, exportedAt: dump.exportedAt ?? null } };
}

/**
 * Replace ALL data with a backup, in one transaction: either everything is replaced or nothing
 * changes. The screen asks first (hard rule 7). Throws if the backup fails checkBackup.
 */
export async function restoreAll(db, dump) {
  const check = checkBackup(dump);
  if (!check.ok) throw new Error(check.error);
  const tx = db.transaction(STORES, 'readwrite');
  const writes = [];
  for (const name of STORES) {
    const store = tx.objectStore(name);
    writes.push(store.clear());
    for (const record of dump[name]) writes.push(store.put(record));
  }
  await Promise.all([...writes, tx.done]); // any failed write aborts the whole transaction
  return check.summary;
}
