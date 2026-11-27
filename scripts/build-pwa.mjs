import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, relative, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

export function renderServiceWorker(files, revision) {
  return `// Generated from this exact build. Only bundled public assets are cached.
const PREFIX = 'easy-d8-' + encodeURIComponent(self.registration.scope) + '-';
const CACHE = PREFIX + ${JSON.stringify(revision)};
const CORE = ${JSON.stringify(files)}.map(file => new URL(file, self.registration.scope).href);
const ALLOWED = new Set(CORE);
const INDEX = new URL('index.html', self.registration.scope).href;
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const isAppNavigation = event.request.mode === 'navigate' &&
    (url.pathname === new URL(self.registration.scope).pathname || url.pathname === new URL(INDEX).pathname);
  if (isAppNavigation) {
    event.respondWith(fetch(event.request).catch(async () => (await caches.open(CACHE)).match(INDEX).then(response => response || Response.error())));
  } else if (ALLOWED.has(url.href)) {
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
  const hash = createHash('sha256');
  for (const file of paths) hash.update(relative(root, file)).update(await readFile(file));
  const revision = hash.digest('hex').slice(0, 16);
  const files = paths.map(path => relative(root, path).split('\\').join('/'));
  await writeFile(resolve(root, 'sw.js'), renderServiceWorker(files, revision));
  console.log(`PWA: ${files.length} bundled assets; cache ${revision}.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) await buildPwa();
