// App-wide database handle: open once, seed from routine.json on first run.
import routineJson from '../../routine.json';
import { openGymDB } from './db.js';
import { seedIfEmpty } from './seed.js';

let dbPromise = null;

export function getDB() {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await openGymDB();
      await seedIfEmpty(db, routineJson);
      requestPersistentStorage();
      return db;
    })();
    dbPromise.catch(() => { dbPromise = null; }); // allow a retry after a failure
  }
  return dbPromise;
}

/**
 * Ask the browser not to auto-delete this app's data when the phone is low on space.
 * Chrome/Android usually grants it for an installed app; Safari/iOS may ignore it.
 * Either way, regular exports (build step 7) remain the real backup.
 */
async function requestPersistentStorage() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch {
    /* not supported — fine */
  }
}
