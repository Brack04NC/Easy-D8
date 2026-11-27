import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { renderServiceWorker } from '../scripts/build-pwa.mjs';

test('PWA never intercepts remote data, APIs, unrelated navigations or writes', async () => {
  const listeners = {};
  const scope = 'https://demo.test/Easy-D8/';
  const self = { registration: { scope }, location: new URL(scope), addEventListener: (type, handler) => { listeners[type] = handler; } };
  const offlineIndex = new Response('offline app');
  const cached = { match: async () => offlineIndex.clone() };
  vm.runInNewContext(renderServiceWorker(['index.html', 'assets/main.js'], 'test'), {
    self, URL, Set, Response, caches: { open: async () => cached }, fetch: async () => { throw new Error('offline'); },
  });
  const intercept = (url, method = 'GET', mode = 'cors') => {
    let response;
    listeners.fetch({ request: { url, method, mode }, respondWith: value => { response = value; } });
    return response;
  };
  assert.equal(intercept('https://firestore.googleapis.com/v1/projects/test/documents'), undefined);
  assert.equal(intercept('https://demo.test/Easy-D8/api/messages'), undefined);
  assert.equal(intercept(scope + 'private-photo.jpg'), undefined);
  assert.equal(intercept(scope + 'assets/main.js', 'POST'), undefined);
  assert.equal(intercept('https://demo.test/other-app/', 'GET', 'navigate'), undefined);
  assert.equal(await (await intercept(scope, 'GET', 'navigate')).text(), 'offline app');
  assert.equal(await (await intercept(scope + 'assets/main.js')).text(), 'offline app');
});
