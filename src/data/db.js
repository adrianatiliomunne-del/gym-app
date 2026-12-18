// IndexedDB schema (SPEC.md section 5). One database on the phone, the source of truth.
// Only the optional widget summary is ever sent anywhere (lib/widgetSync.js).
import { openDB } from 'idb';

export const DB_NAME = 'gym-app';
export const DB_VERSION = 1;

export const STORES = ['exercises', 'routines', 'sessions', 'sets', 'swaps', 'meta'];

/**
 * Stores:
 *  exercises  {id, name, archived, loadType, perSide, variationOf, unit}
 *  routines   {id, name, label, setsPerExercise, exercises:[{exerciseId, seedLastSession}]}
 *  sessions   {id, date 'YYYY-MM-DD', createdAt ISO, routineId|null, type 'cycle'|'extra'}
 *  sets       {id, sessionId, exerciseId, setNumber, weightKg, reps, enteredValue, enteredUnit}
 *  swaps      {id, sessionId, originalExerciseId, substituteExerciseId, temporary}
 *  meta       {key, value}  — seed record, cycle order
 *
 * Future schema changes must bump DB_VERSION and MIGRATE existing data in upgrade(),
 * never drop a store (hard rule 7: never lose data).
 */
export function openGymDB(name = DB_NAME) {
  return openDB(name, DB_VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('exercises', { keyPath: 'id' });
        db.createObjectStore('routines', { keyPath: 'id' });
        const sessions = db.createObjectStore('sessions', { keyPath: 'id' });
        sessions.createIndex('date', 'date');
        const sets = db.createObjectStore('sets', { keyPath: 'id' });
        sets.createIndex('sessionId', 'sessionId');
        sets.createIndex('exerciseId', 'exerciseId');
        const swaps = db.createObjectStore('swaps', { keyPath: 'id' });
        swaps.createIndex('sessionId', 'sessionId');
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    },
  });
}
