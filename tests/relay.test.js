import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import WebSocket from 'ws';
import { attachRelay } from '../server/relay.js';

const SESSION = 'abcdefghijklmnopqrstuvwx';

async function start(opts) {
  const server = http.createServer();
  attachRelay(server, opts);
  await new Promise((r) => server.listen(0, r));
  return { server, port: server.address().port };
}

const clients = [];

function connect(port, role, session = SESSION) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/relay?session=${session}&role=${role}`);
  clients.push(ws);
  const state = { messages: [], code: null };
  ws.on('message', (data, isBinary) => state.messages.push(isBinary ? data : data.toString()));
  state.closed = new Promise((resolve) => ws.on('close', (code) => { state.code = code; resolve(code); }));
  state.open = new Promise((resolve) => ws.on('open', resolve));
  ws.on('error', () => {});
  return { ws, state };
}

const until = async (cond, ms = 2000) => {
  const t = Date.now();
  while (!cond()) {
    if (Date.now() - t > ms) throw new Error('timeout waiting for condition');
    await new Promise((r) => setTimeout(r, 10));
  }
};

async function withRelay(opts, fn) {
  const { server, port } = await start(opts);
  try {
    await fn(port);
  } finally {
    for (const ws of clients.splice(0)) ws.terminate();
    server.closeAllConnections?.();
    server.close();
  }
}

test('a phone frame reaches the PC', () => withRelay({}, async (port) => {
  const pc = connect(port, 'pc');
  await pc.state.open;
  const phone = connect(port, 'phone');
  await phone.state.open;
  phone.ws.send('ciphertext-1');
  await until(() => pc.state.messages.length === 1);
  assert.equal(pc.state.messages[0], 'ciphertext-1');
}));

test('a PC frame reaches the phone', () => withRelay({}, async (port) => {
  const pc = connect(port, 'pc');
  const phone = connect(port, 'phone');
  await Promise.all([pc.state.open, phone.state.open]);
  pc.ws.send('ack');
  await until(() => phone.state.messages.length === 1);
  assert.equal(phone.state.messages[0], 'ack');
}));

test('a phone that connects first has its frame delivered once the PC connects', () => withRelay({}, async (port) => {
  const phone = connect(port, 'phone');
  await phone.state.open;
  phone.ws.send('early');
  await new Promise((r) => setTimeout(r, 50));
  const pc = connect(port, 'pc');
  await until(() => pc.state.messages.length === 1);
  assert.equal(pc.state.messages[0], 'early');
}));

test('a second peer with the same role is closed with 4409', () => withRelay({}, async (port) => {
  const first = connect(port, 'phone');
  await first.state.open;
  const second = connect(port, 'phone');
  assert.equal(await second.state.closed, 4409);
}));

test('a short or invalid session id and an unknown role close with 4400', () => withRelay({}, async (port) => {
  assert.equal(await connect(port, 'pc', 'short').state.closed, 4400);
  assert.equal(await connect(port, 'pc', 'has spaces and is long enough!!').state.closed, 4400);
  assert.equal(await connect(port, 'laptop').state.closed, 4400);
}));

test('an oversized frame closes the socket', () => withRelay({ maxBytes: 100 }, async (port) => {
  const phone = connect(port, 'phone');
  await phone.state.open;
  phone.ws.send('x'.repeat(500));
  assert.equal(await phone.state.closed, 1009);
}));

test('a binary frame is rejected', () => withRelay({}, async (port) => {
  const pc = connect(port, 'pc');
  const phone = connect(port, 'phone');
  await Promise.all([pc.state.open, phone.state.open]);
  phone.ws.send(Buffer.from([1, 2, 3]));
  assert.equal(await phone.state.closed, 1003);
  assert.equal(pc.state.messages.length, 0);
}));

test('closing one side deletes the session so nothing stale is replayed', () => withRelay({}, async (port) => {
  const pc = connect(port, 'pc');
  const phone = connect(port, 'phone');
  await Promise.all([pc.state.open, phone.state.open]);
  phone.ws.send('first');
  await until(() => pc.state.messages.length === 1);
  pc.ws.close();
  await Promise.all([pc.state.closed, phone.state.closed]);
  const pc2 = connect(port, 'pc');
  await pc2.state.open;
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(pc2.state.messages.length, 0);
}));

test('a session expires after the ttl and both sides are closed', () => withRelay({ ttlMs: 100 }, async (port) => {
  const pc = connect(port, 'pc');
  await pc.state.open;
  assert.equal(await pc.state.closed, 4408);
}));

test('a second frame from a phone with no PC yet closes the phone with 1008', () => withRelay({}, async (port) => {
  const phone = connect(port, 'phone');
  await phone.state.open;
  phone.ws.send('one');
  phone.ws.send('two');
  assert.equal(await phone.state.closed, 1008);
}));
