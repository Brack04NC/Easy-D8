import test from 'node:test';
import assert from 'node:assert/strict';
import { birthDate, directionId, pairId, preferencesInput, profileInput } from '../src/lib/domain.ts';
const profile = { name: 'Alex', birthDate: '1995-06-15', bio: 'Conoscersi con rispetto.', city: 'Milano', gender: 'Non binario', intentions: ['Solo se c’è intesa'], avatarId: 'violet', visible: true, acceptCommunity: true, acceptMatching: true };
test('adult age uses the exact birthday, rejects minors and impossible dates', () => {
  const now = new Date('2026-10-09T10:00:00Z');
  assert.equal(birthDate('2008-10-09', now).age, 18);
  assert.throws(() => birthDate('2008-10-10', now));
  assert.throws(() => birthDate('2008-02-30', now));
  assert.throws(() => birthDate('1920-01-01', now));
});
test('profile inputs cannot assign roles, verification, age or status', () => {
  for (const injected of ['role', 'admin', 'status', 'verified', 'age', 'uid']) assert.throws(() => profileInput({ ...profile, [injected]: true }));
  assert.equal(profileInput(profile, new Date("2026-10-17T12:00:00Z")).age, 31);
  assert.throws(() => profileInput({ ...profile, acceptCommunity: false }));
  assert.throws(() => profileInput({ ...profile, acceptMatching: false }));
  assert.deepEqual(profileInput({ ...profile, intentions: [] }).intentions, []);
});
test('only a catalog avatar is accepted, with no external image field', () => {
  for (const avatarId of ['../asset.png', 'https://example.com/photo.webp', 'data:image/png;base64,abc']) assert.throws(() => profileInput({ ...profile, avatarId }));
  assert.throws(() => profileInput({ ...profile, imageUrl: 'https://example.com/photo.webp' }));
  assert.equal(profileInput({ ...profile, avatarId: 'blue' }).avatarId, 'blue');
});
test('pair IDs are order-independent and cannot collide through separator injection', () => {
  assert.equal(pairId('user-b', 'user-a'), pairId('user-a', 'user-b'));
  assert.notEqual(directionId('user-a', 'user-b'), directionId('user-b', 'user-a'));
  for (const id of ['user~a', 'a/b', '../a', '', '$bad']) assert.throws(() => pairId(id, 'b'));
});
test('preferences validate ages and reject undeclared fields', () => {
  const prefs = { ageMin: 18, ageMax: 99, gender: 'Tutti', city: '', intentions: [], visible: true };
  assert.deepEqual(preferencesInput(prefs), prefs);
  for (const patch of [{ ageMin: 17 }, { ageMin: 45, ageMax: 30 }, { ageMax: 100 }, { gender: 'unknown' }, { role: 'admin' }]) assert.throws(() => preferencesInput({ ...prefs, ...patch }));
});
