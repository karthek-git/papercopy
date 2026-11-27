import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePairingLink } from '../shared/pairing.js';

const KEY = 'A'.repeat(43);
const SESSION = 'abcdefghijklmnopqrstuvwx';
const link = (extra = '') => `https://10.39.4.196:3000/phone.html?s=${SESSION}#k=${KEY}${extra}`;
const here = { host: '10.39.4.196:3000' };

test('a valid link from this server gives the session and key', () => {
  assert.deepEqual(parsePairingLink(link(), here), { ok: true, session: SESSION, key: KEY });
});

test('surrounding spaces and line breaks are ignored', () => {
  assert.equal(parsePairingLink(`  \n${link()}\n `, here).ok, true);
});

test('a link from another server is refused with a clear message', () => {
  const result = parsePairingLink(link(), { host: 'evil.example.com' });
  assert.equal(result.ok, false);
  assert.match(result.error, /another server/i);
});

test('http versus https does not matter, only the host does', () => {
  assert.equal(parsePairingLink(link().replace('https', 'http'), here).ok, true);
});

test('text that is not a pairing link is refused', () => {
  for (const bad of ['', 'hello', 'https://10.39.4.196:3000/phone.html', `https://10.39.4.196:3000/phone.html?s=${SESSION}`, `https://10.39.4.196:3000/phone.html#k=${KEY}`]) {
    const result = parsePairingLink(bad, here);
    assert.equal(result.ok, false, bad);
    assert.match(result.error, /pairing link/i);
  }
});

test('a session or key of the wrong shape is refused', () => {
  assert.equal(parsePairingLink(`https://10.39.4.196:3000/phone.html?s=short#k=${KEY}`, here).ok, false);
  assert.equal(parsePairingLink(`https://10.39.4.196:3000/phone.html?s=${SESSION}#k=tooshort`, here).ok, false);
  assert.equal(parsePairingLink(`https://10.39.4.196:3000/phone.html?s=${SESSION}#k=${'!'.repeat(43)}`, here).ok, false);
});

test('null and non-string input is refused without throwing', () => {
  for (const bad of [null, undefined, 42, {}]) assert.equal(parsePairingLink(bad, here).ok, false);
});
