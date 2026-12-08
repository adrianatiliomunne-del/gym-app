import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * After `npm run build`, write dist/sw.js from src/sw.js with the list of every built file
 * (so the whole app, incl. the lazy Excel code and fonts, works offline) and a version hash
 * (so a new deploy replaces the old cache). Dev mode has no service worker.
 */
function serviceWorker() {
  let outDir;
  return {
    name: 'gym-service-worker',
    apply: 'build',
    configResolved(config) { outDir = config.build.outDir; },
    closeBundle() {
      const files = [];
      const walk = (dir) => {
        for (const e of readdirSync(dir, { withFileTypes: true })) {
          const p = join(dir, e.name);
          if (e.isDirectory()) walk(p);
          else if (e.name !== 'sw.js') files.push(p);
        }
      };
      walk(outDir);
      const hash = createHash('sha256');
      const urls = files.sort().map((p) => {
        hash.update(p).update(readFileSync(p));
        return './' + relative(outDir, p).split('\\').join('/');
      });
      urls.unshift('./');
      const template = readFileSync('src/sw.js', 'utf8');
      hash.update(template); // a change to the worker itself also makes a new version
      const sw = template
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__PRECACHE__', JSON.stringify(urls, null, 2));
      writeFileSync(join(outDir, 'sw.js'), sw);
    },
  };
}

// base: './' keeps asset paths relative so the build works on GitHub Pages
// (served from /<repo-name>/) as well as at a domain root.
export default defineConfig({
  plugins: [react(), serviceWorker()],
  base: './',
  // Shown at the bottom of Progress, so it's easy to tell which version the phone is running.
  define: { __BUILD_TIME__: JSON.stringify(new Date().toISOString()) },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  test: {
    // In-memory IndexedDB so data-layer tests run in Node without a browser.
    setupFiles: ['fake-indexeddb/auto'],
  },
});
