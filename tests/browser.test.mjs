import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { build, preview } from 'vite';
import { buildPwa } from '../scripts/build-pwa.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../', import.meta.url));
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const heading = (scope, name) => scope.getByRole('heading', { name, exact: true });

async function login(browser, origin, account, destination) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const origins = new Set([origin, 'http://127.0.0.1:9099', 'http://127.0.0.1:8180']);
  await context.route('**/*', route => origins.has(new URL(route.request().url()).origin) ? route.continue() : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  await page.goto(origin);
  await button(page, 'Ho almeno 18 anni').click();
  await page.getByLabel('Email', { exact: true }).fill(`${account}@example.test`);
  await page.getByLabel('Password', { exact: true }).fill('EasyD8-Local-Test-2026!');
  await button(page, 'Accedi').click();
  await heading(page, destination).waitFor();
  return page;
}

async function send(page, text) {
  await page.getByRole('textbox', { name: 'Il tuo messaggio' }).fill(text);
  await button(page, 'Invia messaggio').click();
}

test('browser smoke: invite, mutual match, two-way chat and scoped review', { timeout: 90_000 }, async t => {
  assert.equal(process.env.GCLOUD_PROJECT, 'demo-easy-d8');
  assert.match(process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '', /^(127\.0\.0\.1|localhost):9099$/);
  assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^(127\.0\.0\.1|localhost):8180$/);

  const output = await mkdtemp(join(tmpdir(), 'easyd8-browser-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  Object.assign(process.env, {
    VITE_APP_MODE: 'connected',
    VITE_BASE_PATH: '/',
    VITE_FIREBASE_PROJECT_ID: 'demo-easy-d8',
    VITE_FIREBASE_API_KEY: 'demo-api-key',
    VITE_FIREBASE_AUTH_DOMAIN: 'demo-easy-d8.firebaseapp.com',
    VITE_FIREBASE_APP_ID: 'demo-app-id',
    VITE_FIREBASE_USE_EMULATORS: 'true',
    VITE_FIREBASE_EMULATOR_HOST: '127.0.0.1',
    VITE_FIREBASE_APP_CHECK_SITE_KEY: '',
  });
  execFileSync(process.execPath, ['admin-tools/scripts/seed-emulator.mjs'], { cwd: root, timeout: 20_000, stdio: 'inherit' });
  await build({ root, mode: 'emulator', build: { outDir: output } });
  await buildPwa(output);
  const server = await preview({ root, mode: 'emulator', build: { outDir: output }, preview: { host: '127.0.0.1', port: 0 } });
  t.after(() => server.close());
  const origin = new URL(server.resolvedUrls.local[0]).origin;

  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
  t.after(() => browser.close());
  const [alice, bob, moderator] = await Promise.all([
    login(browser, origin, 'alice', 'Scopri chi ti va.'),
    login(browser, origin, 'bob', 'Scopri chi ti va.'),
    login(browser, origin, 'admin', 'Segnalazioni aperte'),
  ]);

  await button(alice, 'Mi interessa').click();
  const pending = button(alice, 'Interesse inviato');
  await pending.waitFor();
  assert.equal(await pending.isDisabled(), true);
  await alice.reload();
  await pending.waitFor();
  assert.equal(await pending.isDisabled(), true);
  await button(bob, 'Mi interessa').click();
  await button(bob, 'Scrivi un messaggio').click();
  await button(alice, 'Apri chat').click();

  const incoming = 'Messaggio sintetico di Bob.';
  const reply = 'Risposta sintetica di Alice.';
  await send(bob, incoming);
  await alice.getByText(incoming, { exact: true }).waitFor();
  await send(alice, reply);
  await bob.getByText(reply, { exact: true }).waitFor();

  const bubble = alice.locator('.message-bubble').filter({ hasText: incoming });
  await button(bubble, 'Segnala messaggio').click();
  const report = alice.getByRole('dialog', { name: 'Segnala il messaggio' });
  await report.getByRole('combobox', { name: 'Categoria della segnalazione' }).selectOption('harassment');
  await report.getByRole('textbox', { name: /Motivo della segnalazione/ }).fill('Caso sintetico di moderazione.');
  await button(report, 'Invia segnalazione').click();
  const receipt = report.getByRole('textbox', { name: 'Riferimento della segnalazione' });
  await receipt.waitFor();
  const reference = await receipt.inputValue();
  assert.match(reference, /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/);
  await button(report, 'Chiudi ricevuta').click();

  await moderator.getByRole('textbox', { name: 'Riferimento per il riesame' }).fill(reference);
  await button(moderator, 'Cerca segnalazione').click();
  const review = moderator.getByRole('dialog', { name: 'Esamina segnalazione' });
  await button(review, 'Consulta messaggio segnalato').click();
  await review.getByText(incoming, { exact: true }).waitFor();
  assert.equal(await review.getByText(reply, { exact: true }).count(), 0);
  await review.getByRole('textbox', { name: 'Motivazione interna della decisione' }).fill('Verifica sintetica completata.');
  await review.getByRole('checkbox', { name: 'Rimuovi definitivamente il testo del messaggio' }).check();
  await button(review, 'Registra decisione').click();
  for (const page of [alice, bob]) {
    await page.getByText('Messaggio rimosso dalla moderazione.', { exact: true }).waitFor();
    assert.equal(await page.getByText(incoming, { exact: true }).count(), 0);
  }
});
