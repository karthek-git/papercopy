import { chatCompletionsExtract } from './chatCompletions.js';

const HOST_SUFFIXES = ['.openai.azure.com', '.cognitiveservices.azure.com', '.services.ai.azure.com'];

function need(env, name) {
  const value = env[name];
  if (!value) throw new Error(`${name} is required for the azure provider`);
  return value;
}

export function createAzureProvider(env, deps = {}) {
  const key = need(env, 'AZURE_OPENAI_API_KEY');
  const endpoint = need(env, 'AZURE_OPENAI_ENDPOINT');
  const deployment = need(env, 'AZURE_OPENAI_DEPLOYMENT');
  const version = env.AZURE_OPENAI_API_VERSION || '2024-10-21';

  let parsed;
  try {
    parsed = new URL(endpoint);
  } catch {
    throw new Error('AZURE_OPENAI_ENDPOINT is not a valid URL');
  }
  if (parsed.protocol !== 'https:' || !HOST_SUFFIXES.some((s) => parsed.hostname.endsWith(s))) {
    throw new Error(`AZURE_OPENAI_ENDPOINT must be an https URL on ${HOST_SUFFIXES.join(' or ')}`);
  }

  const url = `${parsed.origin}/openai/deployments/${encodeURIComponent(deployment)}/chat/completions?api-version=${encodeURIComponent(version)}`;
  const timeoutMs = Number(env.EXTRACT_TIMEOUT_MS) || 120000;
  return {
    name: 'azure',
    host: parsed.hostname,
    extract: (images) => chatCompletionsExtract({ url, headers: { 'api-key': key }, images, fetch: deps.fetch, timeoutMs }),
  };
}
