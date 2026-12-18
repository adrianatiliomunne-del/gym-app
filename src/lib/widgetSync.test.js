import { afterEach, describe, expect, it, vi } from 'vitest';
import routineJson from '../../routine.json';
import { openGymDB } from '../data/db.js';
import { seedIfEmpty } from '../data/seed.js';
import { exportAll, getWorkoutHistory, restoreAll, saveSession } from '../data/repo.js';
import { GIST_FILE, STORAGE_KEY, createWidgetSync } from './widgetSync.js';

const TOKEN = 'fake-token-for-tests';

const fakeStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
const reply = (status, body, headers = {}) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers });

/** A tiny GitHub. `gh.next` (a function) answers the next request instead. */
function setup({ gists = [] } = {}) {
  const gh = { gists, calls: [], next: null, online: true, n: 0 };
  const fetch = vi.fn(async (url, { method, headers, body }) => {
    gh.calls.push(method);
    expect(headers.Authorization).toMatch(/^Bearer /);
    expect(body ?? '').not.toContain(TOKEN);
    if (gh.next) { const f = gh.next; gh.next = null; return f(); }
    const id = url.split('/gists/')[1];
    const gist = gh.gists.find((g) => g.id === id);
    if (method === 'GET') return reply(200, gh.gists);
    if (method === 'POST') {
      const g = { ...JSON.parse(body), id: `g${++gh.n}`, owner: { login: 'someone' } };
      gh.gists.push(g);
      return reply(201, g);
    }
    if (!gist) return reply(404, {});
    if (method === 'DELETE') { gh.gists.splice(gh.gists.indexOf(gist), 1); return reply(204); }
    Object.assign(gist.files, JSON.parse(body).files);
    return reply(200, gist);
  });
  const storage = fakeStorage();
  let value = 1;
  const make = () => {
    const s = createWidgetSync({ fetch, storage, isOnline: () => gh.online });
    s.start(async () => ({ value }));
    return s;
  };
  const sent = () => JSON.parse(gh.gists[0].files[GIST_FILE].content).value;
  return { gh, storage, fetch, make, sync: make(), sent, change: (v) => { value = v; } };
}

afterEach(() => vi.restoreAllMocks());

describe('widget sync', () => {
  it('does nothing until connected', async () => {
    const t = setup();
    await t.sync.sync();
    expect(t.fetch).not.toHaveBeenCalled();
  });

  it('creates one unlisted Gist, then updates it; the link has no revision hash', async () => {
    const t = setup();
    await t.sync.connect(` ${TOKEN}\n`);
    expect(t.gh.gists).toHaveLength(1);
    expect(t.gh.gists[0].public).toBe(false);
    t.change(2);
    await t.sync.sync();
    expect(t.gh.calls.at(-1)).toBe('PATCH');
    expect(t.sent()).toBe(2);
    expect(t.gh.gists).toHaveLength(1);
    expect(t.sync.getView()).toMatchObject({
      connected: true, pending: false, error: null, link: `https://gist.githubusercontent.com/someone/g1/raw/${GIST_FILE}`,
    });
  });

  it('reconnecting reuses the Gist, so the link stays the same', async () => {
    const t = setup();
    await t.sync.connect(TOKEN);
    const { link } = t.sync.getView();
    await t.sync.disconnect();
    expect(t.storage.getItem(STORAGE_KEY)).toBeNull();
    await t.sync.connect(TOKEN);
    expect(t.sync.getView().link).toBe(link);
    expect(t.gh.gists).toHaveLength(1);
  });

  it('offline: stays pending, and syncs when the app opens again', async () => {
    const t = setup();
    await t.sync.connect(TOKEN);
    t.gh.online = false;
    t.change(2);
    await t.sync.sync();
    expect(t.sent()).toBe(1);
    expect(t.sync.getView().pending).toBe(true);
    t.gh.online = true;
    const reopened = t.make(); // start() retries
    await vi.waitFor(() => expect(reopened.getView().pending).toBe(false));
    expect(t.sent()).toBe(2);
  });

  it('retries on the online event', async () => {
    const t = setup();
    await t.sync.connect(TOKEN);
    vi.stubGlobal('window', new EventTarget());
    const s = t.make();
    t.gh.next = () => { throw new TypeError('Failed to fetch'); };
    t.change(3);
    await s.sync();
    expect(s.getView()).toMatchObject({ pending: true, error: 'network' });
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(s.getView().pending).toBe(false));
    expect(t.sent()).toBe(3);
    vi.unstubAllGlobals();
  });

  it('401 and 403 mean a rejected token; a rate limit does not', async () => {
    const t = setup();
    await t.sync.connect(TOKEN);
    const cases = [
      [() => reply(401, { message: 'Bad credentials' }), 'auth'],
      [() => reply(403, { message: 'Resource not accessible' }), 'auth'],
      [() => reply(403, {}, { 'x-ratelimit-remaining': '0' }), 'limit'],
      [() => reply(403, { message: 'You have exceeded a secondary rate limit' }), 'limit'],
      [() => reply(500, {}), 'server'],
    ];
    for (const [next, error] of cases) {
      t.gh.next = next;
      await t.sync.sync();
      expect(t.sync.getView()).toMatchObject({ connected: true, pending: true, error });
    }
    await t.sync.connect('fake-new-token'); // replaces the expired one, same Gist
    expect(t.sync.getView()).toMatchObject({ pending: false, error: null });
    expect(t.gh.gists).toHaveLength(1);
  });

  it('a rejected token on Connect is not stored', async () => {
    const t = setup();
    t.gh.next = () => reply(401, {});
    await expect(t.sync.connect(TOKEN)).rejects.toMatchObject({ code: 'auth' });
    await expect(t.sync.connect('two words')).rejects.toMatchObject({ code: 'token' });
    expect(t.storage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('quick changes during a sync: one at a time, then once more with the newest data', async () => {
    const t = setup();
    await t.sync.connect(TOKEN);
    t.gh.calls.length = 0;
    let release;
    t.gh.next = () => new Promise((r) => { release = () => r(reply(200, t.gh.gists[0])); });
    const first = t.sync.sync();
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    t.change(2);
    t.sync.sync();
    t.change(3);
    t.sync.sync();
    expect(t.gh.calls).toHaveLength(1);
    release();
    await first;
    expect(t.gh.calls).toEqual(['PATCH', 'PATCH']);
    expect(t.sent()).toBe(3);
    expect(t.sync.getView()).toMatchObject({ pending: false, syncing: false });
  });

  it('Gist deleted on GitHub: makes a new one and says the link changed', async () => {
    const t = setup();
    await t.sync.connect(TOKEN);
    t.gh.gists.length = 0;
    await t.sync.sync();
    expect(t.gh.gists).toHaveLength(1);
    expect(t.sync.getView().linkChanged).toBe(true);
  });

  it('disconnect can delete the Gist; if that fails it stays connected', async () => {
    const t = setup();
    await t.sync.connect(TOKEN);
    t.gh.next = () => reply(500, {});
    await expect(t.sync.disconnect({ deleteGist: true })).rejects.toMatchObject({ code: 'server' });
    expect(t.sync.getView().connected).toBe(true);
    await t.sync.disconnect({ deleteGist: true });
    expect(t.gh.gists).toHaveLength(0);
    expect(t.sync.getView().connected).toBe(false);
  });

  it('blocked localStorage does not break the app', async () => {
    const blocked = () => { throw new Error('blocked'); };
    const s = createWidgetSync({ fetch: async () => reply(200, []), storage: { getItem: blocked, setItem: blocked, removeItem: blocked } });
    s.start(async () => ({}));
    await s.sync();
    await expect(s.connect(TOKEN)).rejects.toMatchObject({ code: 'storage' });
  });

  it('never shows or logs the token', async () => {
    const logs = ['log', 'warn', 'error'].map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const t = setup();
    await t.sync.connect(TOKEN);
    t.gh.next = () => { throw new Error(`bad header ${TOKEN}`); };
    await t.sync.sync();
    expect(JSON.stringify(t.sync.getView())).not.toContain(TOKEN);
    expect(JSON.stringify(t.gh.gists)).not.toContain(TOKEN);
    logs.forEach((l) => expect(l).not.toHaveBeenCalled());
  });
});

describe('widget sync and the workout data', () => {
  it('a failed sync leaves the workout saved; the backup has no token; a restore keeps the connection', async () => {
    const db = await openGymDB('widget-sync-test');
    await seedIfEmpty(db, routineJson);
    const t = setup();
    vi.stubGlobal('localStorage', t.storage); // as in the app
    await t.sync.connect(TOKEN);
    await saveSession(db, {
      date: '2026-12-16', routineId: 'upper-1', type: 'cycle',
      sets: [{ exerciseId: 'squat', setNumber: 1, weightKg: 100, reps: 5 }],
    });
    t.gh.next = () => reply(500, {});
    await t.sync.sync(); // must not reject
    expect(t.sync.getView().error).toBe('server');
    expect(await getWorkoutHistory(db)).toHaveLength(1);

    const dump = await exportAll(db);
    expect(JSON.stringify(dump)).not.toContain(TOKEN);
    await restoreAll(db, JSON.parse(JSON.stringify(dump)));
    expect(t.sync.getView().connected).toBe(true);
    vi.unstubAllGlobals();
  });
});
