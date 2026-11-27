import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKey, encryptJson, decryptJson } from '../shared/crypto.js';

const B64URL = /^[A-Za-z0-9_-]+$/;

test('generateKey returns 32 random bytes as base64url', async () => {
  const a = await generateKey();
  const b = await generateKey();
  assert.match(a, B64URL);
  assert.equal(a.length, 43);
  assert.notEqual(a, b);
});

test('encrypt then decrypt returns the same object, including umlauts', async () => {
  const key = await generateKey();
  const obj = { name: 'Müller, Jörg', meds: [{ s: 'Apixaban', dose: 2.5 }], ok: true, n: null };
  const payload = await encryptJson(key, obj);
  assert.match(payload, B64URL);
  assert.deepEqual(await decryptJson(key, payload), obj);
});

test('two encryptions of the same object differ', async () => {
  const key = await generateKey();
  assert.notEqual(await encryptJson(key, { a: 1 }), await encryptJson(key, { a: 1 }));
});

test('the wrong key rejects', async () => {
  const payload = await encryptJson(await generateKey(), { a: 1 });
  await assert.rejects(decryptJson(await generateKey(), payload));
});

test('flipping one byte of the payload rejects', async () => {
  const key = await generateKey();
  const payload = await encryptJson(key, { a: 1 });
  const bytes = Buffer.from(payload, 'base64url');
  bytes[bytes.length - 1] ^= 1;
  await assert.rejects(decryptJson(key, bytes.toString('base64url')));
});

test('a payload that is too short rejects', async () => {
  await assert.rejects(decryptJson(await generateKey(), 'AAAA'));
});

const withoutSubtle = async (fn) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', { value: { getRandomValues: original.get.call(globalThis).getRandomValues.bind(original.get.call(globalThis)) }, configurable: true });
  try { await fn(); } finally { Object.defineProperty(globalThis, 'crypto', original); }
};

test('on an insecure page (no crypto.subtle) encryption and decryption reject with a message that says HTTPS', async () => {
  const key = await generateKey();
  const payload = await encryptJson(key, { a: 1 });
  await withoutSubtle(async () => {
    await assert.rejects(encryptJson(key, { a: 1 }), /HTTPS/);
    await assert.rejects(decryptJson(key, payload), /HTTPS/);
  });
});
