import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveLanguage, t, setLanguage, getLanguage, plainKeys } from '../shared/i18n.js';
import { en } from '../shared/i18n/en.js';
import { de } from '../shared/i18n/de.js';

test.afterEach(() => setLanguage('en'));

test('system language: German when the first supported preference is German, otherwise English', () => {
  assert.equal(resolveLanguage('system', ['de-DE', 'en-US']), 'de');
  assert.equal(resolveLanguage('system', ['de']), 'de');
  assert.equal(resolveLanguage('system', ['en-GB', 'de']), 'en');
  assert.equal(resolveLanguage('system', ['fr-FR', 'de-AT']), 'de');
  assert.equal(resolveLanguage('system', ['fr-FR']), 'en');
  assert.equal(resolveLanguage('system', []), 'en');
  assert.equal(resolveLanguage('system', undefined), 'en');
});

test('an explicit choice wins over the system language; junk falls back to the system', () => {
  assert.equal(resolveLanguage('en', ['de-DE']), 'en');
  assert.equal(resolveLanguage('de', ['en-US']), 'de');
  assert.equal(resolveLanguage('xx', ['de-DE']), 'de');
  assert.equal(resolveLanguage(null, ['en-US']), 'en');
});

test('t fills {placeholders} and picks the plural form by count', () => {
  assert.equal(t('born', { dob: '1946-03-04' }), 'Born 1946-03-04');
  assert.equal(t('pages', { count: 1 }), '1 page');
  assert.equal(t('pages', { count: 3 }), '3 pages');
  setLanguage('de');
  assert.equal(getLanguage(), 'de');
  assert.equal(t('born', { dob: '1946-03-04' }), 'Geboren am 1946-03-04');
  assert.equal(t('pages', { count: 1 }), '1 Seite');
  assert.equal(t('pages', { count: 3 }), '3 Seiten');
});

test('an unknown key shows the key, never a blank', () => {
  assert.equal(t('no.such.key'), 'no.such.key');
});

test('German has exactly the same keys and placeholders as English', () => {
  const enKeys = Object.keys(en).sort();
  const deKeys = Object.keys(de).sort();
  assert.deepEqual(deKeys.filter((k) => !(k in en)), [], 'keys only in German');
  assert.deepEqual(enKeys.filter((k) => !(k in de)), [], 'keys missing in German');
  const holes = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
  for (const key of enKeys) {
    assert.equal(holes(de[key]), holes(en[key]), `placeholders differ for ${key}`);
    assert.notEqual(de[key].trim(), '', `empty German text for ${key}`);
  }
});

test('plural keys come in complete one/other pairs', () => {
  for (const dict of [en, de]) {
    for (const key of Object.keys(dict).filter((k) => k.endsWith('.one'))) {
      assert.ok(`${key.slice(0, -4)}.other` in dict, `${key} has no .other`);
    }
  }
  assert.ok(plainKeys(en).includes('born'));
});
