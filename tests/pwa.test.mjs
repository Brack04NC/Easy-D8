import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { renderServiceWorker } from '../scripts/build-pwa.mjs';

function worker(scope, files, { fetch, caches, ...lifecycle }) {
  const listeners = {};
  const self = {
    registration: { scope }, location: new URL(scope),
    addEventListener: (type, handler) => { listeners[type] = handler; },
    ...lifecycle,
  };
  vm.runInNewContext(renderServiceWorker(files, 'test'), { self, URL, Request, Response, caches, fetch });
  function intercept(url, method = 'GET', mode = 'cors') {
    let response;
    listeners.fetch({ request: { url, method, mode }, respondWith: value => { response = value; } });
    return response;
  }
  function dispatch(type) {
    let task;
    listeners[type]({ waitUntil: value => { task = value; } });
    return task;
  }
  return { intercept, dispatch };
}

test('PWA never intercepts remote data, APIs, unrelated navigations or writes', async () => {
  const scope = 'https://demo.test/Easy-D8/';
  const cached = { match: async () => new Response('offline app') };
  const { intercept } = worker(scope, ['index.html', 'assets/main.js'], {
    caches: { open: async () => cached }, fetch: async () => { throw new Error('offline'); },
  });
  assert.equal(intercept('https://firestore.googleapis.com/v1/projects/test/documents'), undefined);
  assert.equal(intercept('https://demo.test/Easy-D8/api/messages'), undefined);
  assert.equal(intercept(scope + 'private-photo.jpg'), undefined);
  assert.equal(intercept(scope + 'assets/main.js', 'POST'), undefined);
  assert.equal(intercept('https://demo.test/other-app/', 'GET', 'navigate'), undefined);
  assert.equal(await (await intercept(scope, 'GET', 'navigate')).text(), 'offline app');
  assert.equal(await (await intercept(scope + 'assets/main.js')).text(), 'offline app');
});

test('PWA public routes use the network first and their own exact offline HTML', async () => {
  for (const scope of ['https://beta.test/', 'https://demo.test/Easy-D8/']) {
    const files = ['index.html', 'privacy/index.html', 'terms/index.html', 'support/index.html'];
    const pages = new Map(files.map(file => [scope + file, file]));
    let networkAvailable = true;
    const { intercept } = worker(scope, files, {
      fetch: async () => {
        if (!networkAvailable) throw new Error('offline');
        return new Response('live page');
      },
      caches: { open: async () => ({ match: async url => pages.has(url) ? new Response(pages.get(url)) : undefined }) },
    });
    assert.equal(await (await intercept(scope + 'privacy/', 'GET', 'navigate')).text(), 'live page');
    networkAvailable = false;
    for (const route of ['privacy/', 'terms/', 'support/']) {
      const url = scope + route;
      assert.equal(await (await intercept(url, 'GET', 'navigate')).text(), route + 'index.html');
      assert.equal(intercept(url + '?private=1', 'GET', 'navigate'), undefined);
      assert.equal(intercept(url, 'GET', 'cors'), undefined);
    }
    assert.equal(intercept(scope + 'account/', 'GET', 'navigate'), undefined);
  }
});

test('PWA navigation stays on the active release while an update is waiting', async () => {
  const scope = 'https://demo.test/Easy-D8/';
  let fetches = 0;
  let indexCached = true;
  const { intercept } = worker(scope, ['index.html'], {
    caches: { open: async () => ({ match: async () => indexCached ? new Response('active release') : undefined }) },
    fetch: async () => {
      fetches++;
      return new Response('network release');
    },
  });
  for (const url of [scope, scope + 'index.html', scope + '?source=home']) {
    assert.equal(await (await intercept(url, 'GET', 'navigate')).text(), 'active release');
  }
  assert.equal(fetches, 0);
  indexCached = false;
  assert.equal(await (await intercept(scope, 'GET', 'navigate')).text(), 'network release');
  assert.equal(fetches, 1);
});

test('PWA waits through install and cleans only its own earlier caches on activation', async () => {
  const scope = 'https://demo.test/Easy-D8/';
  const prefix = 'easy-d8-' + encodeURIComponent(scope) + '-';
  const previous = prefix + 'previous';
  const unrelated = 'easy-d8-' + encodeURIComponent('https://demo.test/') + '-other';
  const deleted = [];
  let claimed = false;
  const { dispatch } = worker(scope, ['index.html'], {
    caches: {
      open: async () => ({ addAll: async requests => {
        assert.deepEqual(Array.from(requests, request => request.url), [scope + 'index.html']);
        assert.equal(requests[0].cache, 'reload');
      } }),
      keys: async () => [previous, prefix + 'test', unrelated],
      delete: async key => deleted.push(key),
    },
    skipWaiting: () => assert.fail('updates must wait for existing tabs to close'),
    clients: { claim: () => { claimed = true; } },
  });
  await dispatch('install');
  assert.deepEqual(deleted, []);
  assert.equal(claimed, false);
  await dispatch('activate');
  assert.deepEqual(deleted, [previous]);
  assert.equal(claimed, true);
});
