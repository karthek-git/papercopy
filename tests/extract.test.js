import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extractDocuments } from '../server/extract.js';
import { createApp } from '../server/app.js';

const IMAGE = { mediaType: 'image/jpeg', data: 'QUJD' };
const fixture = JSON.parse(readFileSync(new URL('../fixtures/demo-extraction.json', import.meta.url), 'utf8'));
const fake = (result) => ({ name: 'fake', extract: async () => result });

test('extractDocuments fills schedule from scheduleRaw', async () => {
  const { patients, provider } = await extractDocuments([IMAGE], fake(structuredClone(fixture)));
  assert.equal(provider, 'fake');
  const apixaban = patients[0].medications.find((m) => m.substance === 'Apixaban');
  assert.deepEqual(apixaban.schedule, { morning: 1, noon: 0, evening: 1, night: 0 });
  const torasemid = patients[0].medications.find((m) => m.substance === 'Torasemid');
  assert.equal(torasemid.schedule, null);
});

test('extractDocuments keeps the two demo patients separate', async () => {
  const { patients } = await extractDocuments([IMAGE], fake(structuredClone(fixture)));
  assert.equal(patients.length, 2);
});

test('extractDocuments gives every patient a stable id p1, p2, ...', async () => {
  const { patients } = await extractDocuments([IMAGE], fake(structuredClone(fixture)));
  assert.deepEqual(patients.map((p) => p.id), ['p1', 'p2']);
});

test('pageOffset shifts every source page and document page to global numbers', async () => {
  const { patients } = await extractDocuments([IMAGE], fake(structuredClone(fixture)), { pageOffset: 3 });
  const brunnhuber = patients[0];
  assert.equal(brunnhuber.diagnoses[0].source.page, 4);
  assert.deepEqual(brunnhuber.documents.map((d) => d.page), [4, 6, 7]);
  assert.equal(brunnhuber.allergies.find((a) => a.id === 'a2').source.page, 4);
});

test('without pageOffset pages stay as the model reported them', async () => {
  const { patients } = await extractDocuments([IMAGE], fake(structuredClone(fixture)));
  assert.equal(patients[0].diagnoses[0].source.page, 1);
});

test('provider output that fails validation is a 422', async () => {
  await assert.rejects(extractDocuments([IMAGE], fake({})), (e) => e.status === 422);
});

test('a provider failure is propagated, never replaced by demo data', async () => {
  const boom = Object.assign(new Error('upstream down'), { status: 502 });
  const provider = { name: 'azure', extract: async () => { throw boom; } };
  await assert.rejects(extractDocuments([IMAGE], provider), (e) => e === boom);
});

async function withServer(provider, fn) {
  const server = await new Promise((resolve) => { const s = createApp({ provider }).listen(0, () => resolve(s)); });
  try { await fn(`http://127.0.0.1:${server.address().port}`); } finally { server.close(); }
}
const post = (base, body) => fetch(`${base}/api/extract`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('endpoint rejects empty images, wrong media types and more than 20 images with 400', async () => {
  await withServer(fake(structuredClone(fixture)), async (base) => {
    assert.equal((await post(base, { images: [] })).status, 400);
    assert.equal((await post(base, {})).status, 400);
    assert.equal((await post(base, { images: [{ mediaType: 'application/pdf', data: 'QUJD' }] })).status, 400);
    assert.equal((await post(base, { images: Array(21).fill(IMAGE) })).status, 400);
  });
});

test('endpoint rejects an invalid pageOffset with 400 and accepts a valid one', async () => {
  await withServer({ name: 'demo', extract: async () => structuredClone(fixture) }, async (base) => {
    for (const bad of [-1, 1.5, 'x', 1001, null]) {
      assert.equal((await post(base, { images: [IMAGE], pageOffset: bad })).status, 400, `pageOffset ${bad}`);
    }
    const ok = await post(base, { images: [IMAGE], pageOffset: 6 });
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).patients[0].diagnoses[0].source.page, 7);
  });
});

test('endpoint returns patients and provider name on success', async () => {
  await withServer({ name: 'demo', extract: async () => structuredClone(fixture) }, async (base) => {
    const res = await post(base, { images: [IMAGE] });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.provider, 'demo');
    assert.equal(body.patients.length, 2);
  });
});

test('endpoint passes a provider error status through with a message', async () => {
  const provider = { name: 'azure', extract: async () => { throw Object.assign(new Error('Rate limit'), { status: 429 }); } };
  await withServer(provider, async (base) => {
    const res = await post(base, { images: [IMAGE] });
    assert.equal(res.status, 429);
    assert.match((await res.json()).error, /Rate limit/);
  });
});

test('health reports the provider name', async () => {
  await withServer(fake({}), async (base) => {
    assert.equal((await (await fetch(`${base}/api/health`)).json()).provider, 'fake');
  });
});
