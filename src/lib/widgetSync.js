// Sends the widget summary to one unlisted GitHub Gist (SPEC.md section 5, "Widget sync").
// Optional and one-way: IndexedDB stays the source of truth, and a failed sync never affects a save.
//
// The token lives in localStorage, NOT in the database: exportAll() copies every store into the
// backup file, and restoreAll() clears them. It must never reach an error message, the console or
// the Gist, so errors here are only short codes and GitHub's own messages are never passed on.

export const GIST_FILE = 'gym-widget.json';
export const STORAGE_KEY = 'gym-app:widget-sync'; // prefixed: localStorage is shared by the whole github.io address
const API = 'https://api.github.com/gists';
const TIMEOUT_MS = 15000;

/** code: 'auth' | 'limit' | 'network' | 'missing' | 'server' | 'token' | 'storage' | 'app' */
export class SyncError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}
const codeOf = (e) => (e instanceof SyncError ? e.code : 'app');

const defaultStorage = () => {
  try { return globalThis.localStorage ?? null; } catch { return null; } // blocked storage throws on access
};

async function failure(res) {
  if (res.status === 401) return 'auth';
  if (res.status === 429) return 'limit';
  if (res.status === 403) {
    // GitHub also answers 403 when there were too many requests; that is not a bad token.
    if (res.headers.get('x-ratelimit-remaining') === '0' || res.headers.get('retry-after')) return 'limit';
    const body = await res.json().catch(() => null);
    return /rate limit/i.test(body?.message ?? '') ? 'limit' : 'auth';
  }
  return res.status === 404 ? 'missing' : 'server';
}

export function createWidgetSync({
  fetch: fetchFn = (...args) => globalThis.fetch(...args),
  storage = defaultStorage(),
  isOnline = () => globalThis.navigator?.onLine !== false,
} = {}) {
  let buildSummary = null; // set by start()
  let running = null; // the sync in progress
  let again = false; // something changed during it: run once more
  let closing = false; // disconnecting: start nothing new
  const listeners = new Set();

  // ---------- saved state: {token, gistId, user, lastSyncedAt, pending, error, linkChanged} ----------
  const read = () => {
    try {
      const s = JSON.parse(storage.getItem(STORAGE_KEY));
      return s && typeof s.token === 'string' ? s : null;
    } catch { return null; }
  };
  const write = (state) => {
    let ok = true;
    try {
      if (state) storage.setItem(STORAGE_KEY, JSON.stringify(state));
      else storage.removeItem(STORAGE_KEY);
    } catch { ok = false; }
    refresh();
    return ok;
  };
  const patch = (changes) => {
    const s = read();
    return s ? write({ ...s, ...changes }) : false;
  };

  // What the screen may see. Never the token.
  const makeView = () => {
    const s = read();
    return {
      connected: !!s,
      syncing: running !== null,
      lastSyncedAt: s?.lastSyncedAt ?? null,
      pending: s?.pending === true,
      error: s?.error ?? null,
      linkChanged: s?.linkChanged === true,
      // No revision hash, so the link always gives the newest version.
      link: s?.gistId && s.user ? `https://gist.githubusercontent.com/${s.user}/${s.gistId}/raw/${GIST_FILE}` : null,
    };
  };
  let view = makeView();
  function refresh() {
    view = makeView();
    listeners.forEach((fn) => fn());
  }

  // ---------- GitHub ----------
  async function request(token, method, path = '', body) {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    try {
      let res;
      try {
        res = await fetchFn(`${API}${path}`, {
          method,
          cache: 'no-store',
          signal: abort.signal,
          headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${token}`,
            ...(body && { 'Content-Type': 'application/json' }),
          },
          ...(body && { body: JSON.stringify(body) }),
        });
      } catch {
        throw new SyncError('network');
      }
      if (!res.ok) throw new SyncError(await failure(res));
      if (res.status === 204) return null;
      try { return await res.json(); } catch { throw new SyncError('network'); } // cut off halfway
    } finally {
      clearTimeout(timer);
    }
  }

  /** The Gist from an earlier connection, so reconnecting keeps the same widget link. */
  async function findGist(token) {
    for (let page = 1; page <= 10; page++) {
      const list = await request(token, 'GET', `?per_page=100&page=${page}`);
      const hit = list.find((g) => g.public === false && g.files?.[GIST_FILE]);
      if (hit) return hit;
      if (list.length < 100) break;
    }
    return null;
  }

  async function send() {
    const { token, gistId } = read();
    const files = { [GIST_FILE]: { content: JSON.stringify(await buildSummary(), null, 2) } };
    if (gistId) {
      try {
        return await request(token, 'PATCH', `/${gistId}`, { files });
      } catch (e) {
        if (codeOf(e) !== 'missing') throw e; // deleted on GitHub: make a new one below
      }
    }
    // Look first, also after a create whose answer got lost, so there is never a second Gist.
    const found = await findGist(token);
    if (found && found.id !== gistId) return request(token, 'PATCH', `/${found.id}`, { files });
    try {
      return await request(token, 'POST', '', { description: 'Gym app widget data', public: false, files });
    } catch (e) {
      throw codeOf(e) === 'missing' ? new SyncError('auth') : e; // 404 on create = no Gists permission
    }
  }

  async function syncOnce() {
    if (!isOnline()) return; // stays pending
    try {
      const before = read().gistId;
      const gist = await send();
      patch({
        gistId: gist.id,
        user: gist.owner?.login ?? read()?.user ?? null,
        lastSyncedAt: new Date().toISOString(),
        pending: again,
        error: null,
        ...(before && before !== gist.id && { linkChanged: true }),
      });
    } catch (e) {
      patch({ pending: true, error: codeOf(e) });
    }
  }

  async function loop() {
    try {
      do {
        again = false;
        await syncOnce();
      } while (again && !closing);
    } finally {
      running = null;
      refresh();
    }
  }

  /** Call after any change to the workouts. Never throws or rejects; does nothing when not connected. */
  function sync() {
    if (!buildSummary || closing || !read()) return Promise.resolve();
    patch({ pending: true });
    if (running) again = true;
    else {
      running = loop();
      refresh();
    }
    return running;
  }

  const retry = () => (read()?.pending ? sync() : Promise.resolve());

  /** Check a token, remember it and sync. Also replaces an expired token. Rejects with a SyncError. */
  async function connect(rawToken) {
    const token = String(rawToken ?? '').trim();
    if (!/^[\x21-\x7e]+$/.test(token)) throw new SyncError('token');
    let found;
    try {
      found = await findGist(token);
    } catch (e) {
      throw codeOf(e) === 'missing' ? new SyncError('auth') : e;
    }
    await running; // an old-token sync must not finish after the new token is saved
    const old = read();
    const gist = old?.gistId
      ? { gistId: old.gistId, user: old.user }
      : { gistId: found?.id ?? null, user: found?.owner?.login ?? null };
    if (!write({ lastSyncedAt: null, linkChanged: false, ...old, ...gist, token, pending: true, error: null })) {
      throw new SyncError('storage');
    }
    await sync();
  }

  /** Forget the token. With deleteGist, delete the Gist first; if that fails, stay connected so it can be retried. */
  async function disconnect({ deleteGist = false } = {}) {
    closing = true;
    try {
      await running; // lets a create finish, so its Gist is known and can be deleted
      const s = read();
      if (deleteGist && s) {
        const id = s.gistId ?? (await findGist(s.token))?.id;
        try {
          if (id) await request(s.token, 'DELETE', `/${id}`);
        } catch (e) {
          if (codeOf(e) !== 'missing') throw e; // already gone is fine
        }
      }
      if (!write(null)) throw new SyncError('storage');
    } finally {
      closing = false;
    }
  }

  /** Begin: retry anything missed now, when back online, and when the app comes back to the front. Returns a stop function. */
  function start(build) {
    buildSummary = build;
    const onVisible = () => { if (document.visibilityState === 'visible') retry(); };
    globalThis.window?.addEventListener('online', retry);
    globalThis.document?.addEventListener('visibilitychange', onVisible);
    retry();
    return () => {
      globalThis.window?.removeEventListener('online', retry);
      globalThis.document?.removeEventListener('visibilitychange', onVisible);
    };
  }

  return {
    start, sync, retry, connect, disconnect,
    linkCopied: () => patch({ linkChanged: false }),
    getView: () => view,
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
