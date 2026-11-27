import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, () => resolve(server));
  });
}

test('GET /api/health reports demo mode when no provider is configured', async () => {
  delete process.env.AZURE_OPENAI_API_KEY;
  delete process.env.EXTRACT_PROVIDER;
  const server = await listen(createApp());
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, demo: true, provider: 'demo' });
  } finally {
    server.close();
  }
});
