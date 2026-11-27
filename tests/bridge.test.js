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
