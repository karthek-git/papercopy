import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';

async function withApp(fn) {
  const server = await new Promise((resolve) => { const s = createApp({ provider: { name: 'demo', extract: async () => ({}) } }).listen(0, () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}/mock-fhir`;
  try { await fn(base); } finally { server.close(); }
}
const json = (res) => res.json();
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

const bundle = () => ({
  resourceType: 'Bundle',
  type: 'transaction',
  entry: [
    { fullUrl: 'urn:uuid:p1', resource: { resourceType: 'Patient', name: [{ text: 'Walter Brunnhuber' }] }, request: { method: 'POST', url: 'Patient' } },
    { fullUrl: 'urn:uuid:c1', resource: { resourceType: 'Condition', code: { text: 'Hyperkaliämie' }, subject: { reference: 'urn:uuid:p1' } }, request: { method: 'POST', url: 'Condition' } },
  ],
});

test('a posted Condition can be read back as a searchset bundle', async () => {
  await withApp(async (base) => {
    assert.equal((await post(base, bundle())).status, 200);
    const result = await json(await fetch(`${base}/Condition`));
    assert.equal(result.resourceType, 'Bundle');
    assert.equal(result.type, 'searchset');
    assert.equal(result.total, 1);
    assert.equal(result.entry[0].resource.code.text, 'Hyperkaliämie');
    assert.ok(result.entry[0].resource.id);
  });
});

test('urn:uuid references are rewritten to Type/id', async () => {
  await withApp(async (base) => {
    await post(base, bundle());
    const [{ resource: patient }] = (await json(await fetch(`${base}/Patient`))).entry;
    const [{ resource: condition }] = (await json(await fetch(`${base}/Condition`))).entry;
    assert.equal(condition.subject.reference, `Patient/${patient.id}`);
  });
});

test('_dump differs before and after a post and DELETE empties it', async () => {
  await withApp(async (base) => {
    const before = await json(await fetch(`${base}/_dump`));
    assert.deepEqual(before, {});
    await post(base, bundle());
    const after = await json(await fetch(`${base}/_dump`));
    assert.deepEqual(Object.keys(after).sort(), ['Condition', 'Patient']);
    assert.equal((await fetch(base, { method: 'DELETE' })).status, 204);
    assert.deepEqual(await json(await fetch(`${base}/_dump`)), {});
  });
});

test('a body that is not a Bundle is rejected with 400', async () => {
  await withApp(async (base) => {
    assert.equal((await post(base, { resourceType: 'Patient' })).status, 400);
    assert.equal((await post(base, {})).status, 400);
  });
});

test('a bundle with an invalid entry stores nothing', async () => {
  await withApp(async (base) => {
    const bad = bundle();
    bad.entry.push({ fullUrl: 'urn:uuid:x', resource: {} });
    assert.equal((await post(base, bad)).status, 400);
    assert.deepEqual(await json(await fetch(`${base}/_dump`)), {});
  });
});

test('reading an unknown resource type returns an empty searchset', async () => {
  await withApp(async (base) => {
    const result = await json(await fetch(`${base}/Observation`));
    assert.equal(result.total, 0);
    assert.deepEqual(result.entry, []);
  });
});

test('a resource type with odd characters is rejected', async () => {
  await withApp(async (base) => {
    assert.equal((await fetch(`${base}/Con..dition`)).status, 400);
  });
});
