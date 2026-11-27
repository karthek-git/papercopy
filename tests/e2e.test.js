import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import WebSocket from 'ws';
import { createApp } from '../server/app.js';
import { attachRelay } from '../server/relay.js';
import { generateKey, encryptJson, decryptJson } from '../shared/crypto.js';
import { confirmedPayload } from '../shared/review.js';
import { toFhirBundle } from '../shared/fhir.js';
import { safetyFlags } from '../shared/flags.js';

const SESSION = 'abcdefghijklmnopqrstuvwx';
const CATEGORIES = ['diagnoses', 'medications', 'allergies', 'followups', 'freetext'];

async function withServer(opts, fn) {
  const server = http.createServer(createApp(opts));
  attachRelay(server);
  await new Promise((r) => server.listen(0, r));
  const sockets = [];
  const open = (role) => new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${server.address().port}/relay?session=${SESSION}&role=${role}`);
    sockets.push(ws);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
  try {
    await fn(`http://127.0.0.1:${server.address().port}`, open);
  } finally {
    sockets.forEach((s) => s.terminate());
    server.closeAllConnections?.();
    server.close();
  }
}

const received = (ws) => new Promise((resolve) => ws.once('message', (d) => resolve(d.toString())));
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const idsOf = (p) => CATEGORIES.flatMap((k) => p[k].map((i) => i.id));

async function phoneSide(base, key) {
  const res = await post(`${base}/api/extract`, { images: [{ mediaType: 'image/jpeg', data: '/9j/4AAQ' }] });
  assert.equal(res.status, 200);
  const { patients } = await res.json();
  const selected = Object.fromEntries(patients.map((p) => [p.id, idsOf(p)]));
  const flags = Object.fromEntries(patients.map((p) => [p.id, safetyFlags(p)]));
  return encryptJson(key, confirmedPayload(patients, selected, flags));
}

test('phone to PC to FHIR: demo extraction, encrypted relay, bundle write', async () => {
  await withServer({}, async (base, open) => {
    const key = await generateKey();
    const pc = await open('pc');
    const phone = await open('phone');
    const arrival = received(pc);
    phone.send(await phoneSide(base, key));

    const payload = await decryptJson(key, await arrival);
    assert.deepEqual(payload.patients.map((p) => p.name), ['Walter Brunnhuber', 'Anton Sedlmair']);
    assert.ok(payload.flags.some((f) => f.id === 'allergy-conflict' && f.patientId === 'p1'));

    for (const patient of payload.patients) {
      const bundle = toFhirBundle(patient, payload.confirmedIds[patient.id], { scanId: SESSION, confirmedAt: new Date().toISOString() });
      assert.equal((await post(`${base}/mock-fhir`, bundle)).status, 200);
    }

    const meds = await (await fetch(`${base}/mock-fhir/MedicationStatement`)).json();
    const apixaban = meds.entry.map((e) => e.resource).find((r) => r.medicationCodeableConcept.text === 'Apixaban');
    assert.match(apixaban.note[0].text, /2\.5 mg/);
    const conditions = await (await fetch(`${base}/mock-fhir/Condition`)).json();
    const hyper = conditions.entry.map((e) => e.resource).find((r) => /Hyperkali/.test(r.code.text));
    assert.equal(hyper.clinicalStatus.coding[0].code, 'resolved');
  });
});

test('a payload encrypted with another key cannot be decrypted and nothing is written', async () => {
  await withServer({}, async (base, open) => {
    const pc = await open('pc');
    const phone = await open('phone');
    const arrival = received(pc);
    phone.send(await phoneSide(base, await generateKey()));
    await assert.rejects(decryptJson(await generateKey(), await arrival));
    const dump = await (await fetch(`${base}/mock-fhir/_dump`)).json();
    assert.deepEqual(dump, {});
  });
});

test('GET /api/config returns the configured public url, or null', async () => {
  await withServer({ publicUrl: null }, async (base) => {
    assert.deepEqual(await (await fetch(`${base}/api/config`)).json(), { publicUrl: null });
  });
  await withServer({ publicUrl: 'https://192.168.0.5:3000' }, async (base) => {
    assert.deepEqual(await (await fetch(`${base}/api/config`)).json(), { publicUrl: 'https://192.168.0.5:3000' });
  });
});

test('there is no server-side QR endpoint, so the key in the pairing url never reaches the server', async () => {
  await withServer({}, async (base) => {
    const res = await fetch(`${base}/api/qr?text=${encodeURIComponent('https://x/phone.html?s=a#k=b')}`);
    assert.equal(res.status, 404);
  });
});
