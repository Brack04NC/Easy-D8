import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeProfile } from '../src/lib/firebase/normalize-profile.ts';
const valid = { name: 'Test adulto', age: 28, visible: true, imageUrl: '/profiles/giulia.webp', intentions: ['Stasera'] };

test('Rejects missing, invalid and underage ages instead of promoting them to 18', () => {
  for (const age of [undefined, null, 17, -1, '28', 18.5, Infinity, NaN, 100]) {
    assert.equal(normalizeProfile('test', { ...valid, age }), null);
  }
  assert.equal(normalizeProfile('test', { ...valid, age: 18 }).age, 18);
});
test('Hidden or unnamed profiles and non-HTTPS image URLs are rejected', () => {
  assert.equal(normalizeProfile('test', { ...valid, visible: false }), null);
  assert.equal(normalizeProfile('test', { ...valid, name: '   ' }), null);
  for (const imageUrl of ['javascript:alert(1)', 'data:image/svg+xml,test', '//example.com/a.jpg', 'http://example.com/a.jpg', 'https://u:p@example.com/a.jpg']) {
    assert.equal(normalizeProfile('test', { ...valid, imageUrl }), null);
  }
});
test('Whitelists display fields, cleans arrays and preserves portable bundled assets', () => {
  const profile = normalizeProfile('test', { ...valid, intentions: ['A', 12, ' A ', '', 'B'], privateEmail: 'never-return@example.test', distanceKm: NaN });
  assert.deepEqual(profile.intentions, ['A', 'B']);
  assert.equal(profile.image, 'profiles/giulia.webp');
  assert.equal(profile.distance, 'Zona non indicata');
  assert.equal('privateEmail' in profile, false);
});
