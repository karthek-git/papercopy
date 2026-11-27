import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { isNative, sendToKeyboard, clearKeyboard } from '../shared/bridge.js';

let posted;
const install = (postMessage) => {
  globalThis.webkit = { messageHandlers: { keyboardBridge: { postMessage } } };
};
beforeEach(() => { posted = []; });
afterEach(() => { delete globalThis.webkit; });

const item = (id) => ({ id, kind: 'medication', label: 'Apixaban', text: 'Apixaban 2.5 mg' });
const secondsAhead = (iso) => (new Date(iso).getTime() - Date.now()) / 1000;

test('isNative is false without the bridge and true with it', () => {
  assert.equal(isNative(), false);
  install((m) => posted.push(m));
  assert.equal(isNative(), true);
});

test('sendToKeyboard posts items with an expiry about ttl seconds ahead', () => {
  install((m) => posted.push(m));
  assert.equal(sendToKeyboard([item('m1')], 60), true);
  assert.equal(posted[0].type, 'set');
  assert.deepEqual(posted[0].items, [item('m1')]);
  const s = secondsAhead(posted[0].expiresAt);
  assert.ok(s > 55 && s <= 60, `expiresAt is ${s}s ahead`);
});

test('the default ttl is 900 seconds', () => {
  install((m) => posted.push(m));
  sendToKeyboard([item('m1')]);
  const s = secondsAhead(posted[0].expiresAt);
  assert.ok(s > 895 && s <= 900, `expiresAt is ${s}s ahead`);
});

test('clearKeyboard posts a clear message', () => {
  install((m) => posted.push(m));
  assert.equal(clearKeyboard(), true);
  assert.deepEqual(posted, [{ type: 'clear' }]);
});

test('both return false and post nothing when not native', () => {
  assert.equal(sendToKeyboard([item('m1')]), false);
  assert.equal(clearKeyboard(), false);
  assert.deepEqual(posted, []);
});

test('a throwing postMessage yields false, not an exception', () => {
  install(() => { throw new Error('native side gone'); });
  assert.equal(sendToKeyboard([item('m1')]), false);
  assert.equal(clearKeyboard(), false);
});

test('more than 200 items are refused before posting', () => {
  install((m) => posted.push(m));
  assert.equal(sendToKeyboard(Array.from({ length: 201 }, (_, i) => item(`m${i}`))), false);
  assert.deepEqual(posted, []);
});

import { isNativeScanner, scanWithNativeScanner } from '../shared/bridge.js';

const installScanner = (postMessage) => { globalThis.webkit = { messageHandlers: { documentScanner: { postMessage } } }; };
const jpeg = (data = 'QUJD') => ({ mediaType: 'image/jpeg', data });

test('isNativeScanner is false without the scanner handler and true with it', () => {
  assert.equal(isNativeScanner(), false);
  installScanner(async () => []);
  assert.equal(isNativeScanner(), true);
});

test('scanWithNativeScanner posts a scan request and returns only mediaType and data of each page', async () => {
  const sent = [];
  installScanner(async (m) => { sent.push(m); return [{ ...jpeg('AAA'), extra: 'x' }, jpeg('BBB')]; });
  const pages = await scanWithNativeScanner();
  assert.deepEqual(sent, [{ type: 'scan', maxEdge: 2000 }]);
  assert.deepEqual(pages, [jpeg('AAA'), jpeg('BBB')]);
});

test('a cancelled scan (empty reply) returns no pages', async () => {
  installScanner(async () => []);
  assert.deepEqual(await scanWithNativeScanner(), []);
});

test('replies that are not a valid page list are rejected', async () => {
  for (const bad of [null, 'oops', { pages: [] }, [jpeg(''), jpeg()], [{ mediaType: 'image/png', data: 'QUJD' }], [{ data: 'QUJD' }], Array.from({ length: 21 }, () => jpeg())]) {
    installScanner(async () => bad);
    await assert.rejects(scanWithNativeScanner(), /scanner/i, `reply ${JSON.stringify(bad)?.slice(0, 40)}`);
  }
});

test('a rejected native promise or a thrown error becomes a readable error', async () => {
  installScanner(async () => { throw 'Scanning is not supported on this device'; });
  await assert.rejects(scanWithNativeScanner(), /not supported on this device/);
  installScanner(() => { throw new Error('handler gone'); });
  await assert.rejects(scanWithNativeScanner(), /handler gone/);
});

test('scanWithNativeScanner rejects outside the native shell', async () => {
  await assert.rejects(scanWithNativeScanner(), /not available/);
});
