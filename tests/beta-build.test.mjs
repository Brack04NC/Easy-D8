import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { COMMUNITY_VERSION, MATCHING_CONSENT_VERSION } from '../src/lib/domain.ts';

const root = fileURLToPath(new URL('../', import.meta.url));

test('beta build uses only current approved pages and discards stale release output', { timeout: 90_000 }, async t => {
  const fixture = await mkdtemp(join(tmpdir(), 'easyd8-beta-build-'));
  t.after(() => rm(fixture, { recursive: true, force: true }));
  for (const entry of ['src', 'scripts', 'public', 'index.html', 'package.json', 'postcss.config.mjs', 'tsconfig.json', 'capacitor.config.ts', 'vite.config.ts']) {
    await cp(join(root, entry), join(fixture, entry), { recursive: true });
  }
  await symlink(join(root, 'node_modules'), join(fixture, 'node_modules'), 'junction');

  const env = {
    ...process.env,
    VITE_APP_MODE: 'connected',
    VITE_BASE_PATH: '/',
    VITE_FIREBASE_PROJECT_ID: 'fixture-easy-d8',
    VITE_FIREBASE_API_KEY: 'synthetic-key',
    VITE_FIREBASE_AUTH_DOMAIN: 'fixture-easy-d8.firebaseapp.com',
    VITE_FIREBASE_APP_ID: 'synthetic-app-id',
    VITE_FIREBASE_USE_EMULATORS: 'false',
    VITE_FIREBASE_APP_CHECK_SITE_KEY: '',
  };
  delete env.EASY_D8_BETA_RELEASE_APPROVAL;
  function run(approval) {
    const result = spawnSync(process.execPath, ['scripts/build-beta.mjs'], {
      cwd: fixture,
      env: approval ? { ...env, EASY_D8_BETA_RELEASE_APPROVAL: JSON.stringify(approval) } : env,
      encoding: 'utf8',
      timeout: 25_000,
    });
    if (result.error) throw result.error;
    return { status: result.status, output: result.stdout + result.stderr };
  }

  const release = join(fixture, 'dist-beta');
  const unrelated = join(fixture, 'dist', 'demo.txt');
  await mkdir(release);
  await writeFile(join(release, 'stale.txt'), 'old release');
  await mkdir(join(fixture, 'dist'));
  await writeFile(unrelated, 'demo');
  await writeFile(join(fixture, 'public', 'privacy', 'index.html'), '<p class="draft">Bozza sintetica di test</p>');
  const draft = run();
  assert.notEqual(draft.status, 0, draft.output);
  assert.match(draft.output, /Completa la pagina \/privacy\//);
  await assert.rejects(readdir(release), { code: 'ENOENT' });
  assert.equal(await readFile(unrelated, 'utf8'), 'demo');

  const approval = {
    reference: 'synthetic-record-only-for-ci',
    approvedAt: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
    siteOrigin: 'https://beta.example.test',
    firebaseProjectId: env.VITE_FIREBASE_PROJECT_ID,
    communityVersion: COMMUNITY_VERSION,
    matchingConsentVersion: MATCHING_CONSENT_VERSION,
    documents: {},
  };
  for (const page of ['privacy', 'terms', 'support']) {
    const path = join(fixture, 'public', page, 'index.html');
    const html = `<html lang="it"><head><title>Fixture ${page}</title></head><body>Solo dati sintetici per la CI.</body></html>`;
    await writeFile(path, html);
    approval.documents[page] = createHash('sha256').update(html).digest('hex');
  }

  const accepted = run(approval);
  assert.equal(accepted.status, 0, accepted.output);
  for (const path of ['index.html', 'sw.js', '_headers', 'privacy/index.html', 'terms/index.html', 'support/index.html']) {
    const content = await readFile(join(release, path), 'utf8');
    assert.ok(content.length > 0);
    assert.ok(!content.includes(approval.reference));
  }
  const assets = join(release, 'assets');
  const bundles = (await readdir(assets)).filter(name => name.endsWith('.js'));
  const contents = await Promise.all(bundles.map(name => readFile(join(assets, name), 'utf8')));
  assert.ok(contents.some(bundle => bundle.includes(approval.siteOrigin)));
  assert.ok(contents.every(bundle => !bundle.includes(approval.reference)));

  await writeFile(join(fixture, 'public', 'terms', 'index.html'), 'Changed after approval');
  const changed = run(approval);
  assert.notEqual(changed.status, 0, changed.output);
  assert.match(changed.output, /contenuto di \/terms\/ differisce/);
  await assert.rejects(readdir(release), { code: 'ENOENT' });
  assert.equal(await readFile(unrelated, 'utf8'), 'demo');
});
