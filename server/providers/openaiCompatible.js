import { chatCompletionsExtract } from './chatCompletions.js';

function need(env, name) {
  const value = env[name];
  if (!value) throw new Error(`${name} is required for the openai-compatible provider`);
  return value;
}

export function createOpenAiCompatibleProvider(env, deps = {}) {
  const base = need(env, 'OPENAI_COMPAT_BASE_URL').replace(/\/+$/, '');
  const model = need(env, 'OPENAI_COMPAT_MODEL');
  const headers = env.OPENAI_COMPAT_API_KEY ? { Authorization: `Bearer ${env.OPENAI_COMPAT_API_KEY}` } : {};
  const timeoutMs = Number(env.EXTRACT_TIMEOUT_MS) || 120000;
  return {
    name: 'openai-compatible',
    extract: (images) => chatCompletionsExtract({ url: `${base}/chat/completions`, headers, model, images, fetch: deps.fetch, timeoutMs }),
  };
}
