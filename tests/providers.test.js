import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getProvider } from '../server/providers/index.js';
import { chatCompletionsExtract } from '../server/providers/chatCompletions.js';

const IMAGES = [{ mediaType: 'image/jpeg', data: 'QUJD' }];
const AZURE_ENV = {
  AZURE_OPENAI_API_KEY: 'secret-key',
  AZURE_OPENAI_ENDPOINT: 'https://r.openai.azure.com',
  AZURE_OPENAI_DEPLOYMENT: 'd',
};

function reply(content, over = {}) {
  return async () => ({
    ok: true,
    status: 200,
    json: async () => ({ choices: [{ message: { content } }] }),
    text: async () => content,
    ...over,
  });
}

function recorder(content) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return reply(content)();
  };
  return { fn, calls };
}

test('getProvider defaults to demo without any settings', () => {
  assert.equal(getProvider({}).name, 'demo');
});

test('getProvider picks azure when its key and endpoint are configured', () => {
  assert.equal(getProvider(AZURE_ENV).name, 'azure');
});

test('azure accepts a Foundry services.ai.azure.com endpoint and uses the same deployment path', async () => {
  const { fn, calls } = recorder('{"patients":[]}');
  const provider = getProvider({ ...AZURE_ENV, AZURE_OPENAI_ENDPOINT: 'https://r.services.ai.azure.com/' }, { fetch: fn });
  assert.equal(provider.host, 'r.services.ai.azure.com');
  await provider.extract(IMAGES);
  assert.equal(calls[0].url, 'https://r.services.ai.azure.com/openai/deployments/d/chat/completions?api-version=2024-10-21');
});

test('azure rejects an http endpoint and a non-azure host, naming AZURE_OPENAI_ENDPOINT', () => {
  for (const endpoint of ['http://r.openai.azure.com', 'https://evil.example.com']) {
    assert.throws(
      () => getProvider({ ...AZURE_ENV, EXTRACT_PROVIDER: 'azure', AZURE_OPENAI_ENDPOINT: endpoint }),
      /AZURE_OPENAI_ENDPOINT/,
    );
  }
});

test('azure names a missing deployment setting', () => {
  assert.throws(() => getProvider({ EXTRACT_PROVIDER: 'azure', AZURE_OPENAI_API_KEY: 'k', AZURE_OPENAI_ENDPOINT: 'https://r.openai.azure.com' }), /AZURE_OPENAI_DEPLOYMENT/);
});

test('openai-compatible without base url or model throws naming OPENAI_COMPAT_BASE_URL', () => {
  assert.throws(() => getProvider({ EXTRACT_PROVIDER: 'openai-compatible' }), /OPENAI_COMPAT_BASE_URL/);
  assert.throws(() => getProvider({ EXTRACT_PROVIDER: 'openai-compatible', OPENAI_COMPAT_BASE_URL: 'http://localhost:11434/v1' }), /OPENAI_COMPAT_MODEL/);
});

test('unknown EXTRACT_PROVIDER throws', () => {
  assert.throws(() => getProvider({ EXTRACT_PROVIDER: 'nope' }), /EXTRACT_PROVIDER/);
});

test('azure provider calls the deployment url with api-key header and strict json_schema, without a model field', async () => {
  const { fn, calls } = recorder('{"patients":[]}');
  const provider = getProvider(AZURE_ENV, { fetch: fn });
  assert.deepEqual(await provider.extract(IMAGES), { patients: [] });
  const [{ url, init, body }] = calls;
  assert.equal(url, 'https://r.openai.azure.com/openai/deployments/d/chat/completions?api-version=2024-10-21');
  assert.equal(init.headers['api-key'], 'secret-key');
  assert.equal(init.headers.Authorization, undefined);
  assert.equal('model' in body, false);
  assert.equal(body.response_format.type, 'json_schema');
  assert.equal(body.response_format.json_schema.strict, true);
  const parts = body.messages.at(-1).content;
  const image = parts.find((p) => p.type === 'image_url');
  assert.equal(image.image_url.url, 'data:image/jpeg;base64,QUJD');
  assert.equal(image.image_url.detail, 'high');
});

test('a trailing slash on the azure endpoint is tolerated', async () => {
  const { fn, calls } = recorder('{"patients":[]}');
  await getProvider({ ...AZURE_ENV, AZURE_OPENAI_ENDPOINT: 'https://r.openai.azure.com/' }, { fetch: fn }).extract(IMAGES);
  assert.match(calls[0].url, /^https:\/\/r\.openai\.azure\.com\/openai\/deployments\//);
});

test('a reply wrapped in a json code fence is parsed', async () => {
  const out = await chatCompletionsExtract({
    url: 'http://x', headers: {}, images: IMAGES, timeoutMs: 1000,
    fetch: reply('```json\n{"patients":[]}\n```'),
  });
  assert.deepEqual(out, { patients: [] });
});

test('a non-json reply throws with status 422', async () => {
  await assert.rejects(
    chatCompletionsExtract({ url: 'http://x', headers: {}, images: IMAGES, timeoutMs: 1000, fetch: reply('Sorry, I cannot read this.') }),
    (e) => e.status === 422,
  );
});

test('a 429 reply throws status 429 and never echoes the request body', async () => {
  const fetch = async () => ({ ok: false, status: 429, json: async () => ({ error: { message: 'Rate limit' } }), text: async () => 'Rate limit' });
  await assert.rejects(
    chatCompletionsExtract({ url: 'http://x', headers: {}, images: IMAGES, timeoutMs: 1000, fetch }),
    (e) => e.status === 429 && /Rate limit/.test(e.message) && !e.message.includes('QUJD'),
  );
});

test('a fetch that never resolves times out with status 504', async () => {
  const fetch = () => new Promise(() => {});
  await assert.rejects(
    chatCompletionsExtract({ url: 'http://x', headers: {}, images: IMAGES, timeoutMs: 50, fetch }),
    (e) => e.status === 504,
  );
});

test('openai-compatible provider sends Authorization only when a key is set and includes the model', async () => {
  const base = { EXTRACT_PROVIDER: 'openai-compatible', OPENAI_COMPAT_BASE_URL: 'http://localhost:11434/v1', OPENAI_COMPAT_MODEL: 'gemma' };
  const a = recorder('{"patients":[]}');
  await getProvider(base, { fetch: a.fn }).extract(IMAGES);
  assert.equal(a.calls[0].url, 'http://localhost:11434/v1/chat/completions');
  assert.equal(a.calls[0].init.headers.Authorization, undefined);
  assert.equal(a.calls[0].body.model, 'gemma');
  const b = recorder('{"patients":[]}');
  await getProvider({ ...base, OPENAI_COMPAT_API_KEY: 'k' }, { fetch: b.fn }).extract(IMAGES);
  assert.equal(b.calls[0].init.headers.Authorization, 'Bearer k');
});

test('demo provider returns Brunnhuber and Sedlmair as separate patients', async () => {
  const out = await getProvider({}).extract(IMAGES);
  assert.deepEqual(out.patients.map((p) => p.name), ['Walter Brunnhuber', 'Anton Sedlmair']);
});

test('each image is preceded by a "Page n:" label so the page index matches the image order', async () => {
  const { fn, calls } = recorder('{"patients":[]}');
  const two = [{ mediaType: 'image/jpeg', data: 'QUJD' }, { mediaType: 'image/png', data: 'REVG' }];
  await getProvider(AZURE_ENV, { fetch: fn }).extract(two);
  const parts = calls[0].body.messages.at(-1).content;
  const firstImage = parts.findIndex((p) => p.type === 'image_url');
  assert.equal(parts[firstImage - 1].text, 'Page 1:');
  assert.equal(parts[firstImage + 1].text, 'Page 2:');
  assert.equal(parts[firstImage + 2].type, 'image_url');
  assert.equal(parts[firstImage + 2].image_url.url, 'data:image/png;base64,REVG');
});
