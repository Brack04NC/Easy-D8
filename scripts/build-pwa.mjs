import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, relative, basename, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export function renderServiceWorker(files, revision) {
  return `// Generated from this exact build. Only bundled public assets are cached.
const SCOPE = new URL(self.registration.scope);
const PREFIX = 'easy-d8-' + encodeURIComponent(SCOPE.href) + '-';
const CACHE = PREFIX + ${JSON.stringify(revision)};
const CORE = ${JSON.stringify(files)}.map(file => new URL(file, SCOPE).href);
const ALLOWED = new Set(CORE);
const INDEX = new URL('index.html', SCOPE);
const LEGAL_PAGES = new Map();
for (const path of ['privacy/', 'terms/', 'support/']) {
  const route = new URL(path, SCOPE);
  const document = new URL('index.html', route);
  if (ALLOWED.has(document.href)) LEGAL_PAGES.set(route.href, document.href);
}
self.addEventListener('install', event => {
  // Keep the previous worker and its assets until all its clients have closed.
  event.waitUntil(caches.open(CACHE).then(cache =>
    cache.addAll(CORE.map(url => new Request(url, { cache: 'reload' })))));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (event.request.mode === 'navigate') {
    const appNavigation = url.pathname === SCOPE.pathname || url.pathname === INDEX.pathname;
    if (appNavigation) {
      // Serve HTML from the same release as this worker and its cached assets.
      event.respondWith(caches.open(CACHE).then(async cache =>
        (await cache.match(INDEX.href)) || fetch(event.request)));
      return;
    }
    const offlinePage = LEGAL_PAGES.get(url.href);
    if (offlinePage) {
      event.respondWith(fetch(event.request).catch(async () => {
        const cache = await caches.open(CACHE);
        return (await cache.match(offlinePage)) || Response.error();
      }));
      return;
    }
  }
  if (ALLOWED.has(url.href)) {
    event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(event.request)) || fetch(event.request)));
  }
  // Firestore, Auth, arbitrary URLs, remote portraits and API calls are never cached.
});
`;
}

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(entry => entry.isDirectory() ? walk(resolve(directory, entry.name)) : [resolve(directory, entry.name)]));
  return nested.flat();
}

export async function buildPwa(directory = 'dist') {
  const root = resolve(directory);
  const paths = (await walk(root)).filter(p => basename(p) !== 'sw.js' && /\.(html|js|css|png|svg|webp|webmanifest)$/.test(p)).sort();
  const files = paths.map(path => relative(root, path).split(sep).join('/'));
  const hash = createHash('sha256').update(renderServiceWorker(files, ''));
  for (const file of paths) hash.update(relative(root, file)).update(await readFile(file));
  const revision = hash.digest('hex').slice(0, 16);
  await writeFile(resolve(root, 'sw.js'), renderServiceWorker(files, revision));
  console.log(`PWA: ${files.length} bundled assets; cache ${revision}.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) await buildPwa();
