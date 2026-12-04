/* Service worker: keeps the whole app on the phone so it opens with no signal at the gym.
 * Not bundled by Vite. At build time vite.config.js copies this file to dist/sw.js and fills in
 * PRECACHE (every built file) and VERSION (a hash of them). Your workouts are in IndexedDB,
 * not here — this cache only holds the app's own files.
 */
const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__;
const CACHE = `gym-app-${VERSION}`;

self.addEventListener('install', (event) => {
  // Download the new version in the background; the open app keeps running meanwhile.
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  // Remove older versions' caches (app files only; never touches workout data).
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('gym-app-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // Cache first, so it opens instantly even on bad gym wifi. Updates arrive through a new
  // sw.js (the browser checks it on each open) and show up on the next launch.
  // Look up by address only: module scripts are requested with an Origin header, and a
  // "Vary: Origin" response header would otherwise make the saved copy never match.
  // Page visits get the app; a direct visit to a file (an icon, the manifest) gets that file.
  const isAppPage = req.mode === 'navigate' && !/\.[a-z0-9]+$/i.test(new URL(req.url).pathname);
  const lookup = isAppPage
    ? caches.match('./index.html', { ignoreSearch: true, ignoreVary: true })
    : caches.match(req.url, { ignoreVary: true });
  event.respondWith(lookup.then((hit) => hit || fetch(req)));
});
