import { SYSTEM_PROMPT } from '../prompt.js';
import { EXTRACTION_SCHEMA } from '../../shared/schema.js';
import { httpError } from '../errors.js';

const FENCE = /^```(?:json)?\s*([\s\S]*?)\s*```$/i;

function parseReply(content) {
  if (typeof content !== 'string') throw httpError(422, 'Model returned no content');
  const trimmed = content.trim();
  const fenced = trimmed.match(FENCE);
  try {
    return JSON.parse(fenced ? fenced[1] : trimmed);
  } catch {
    throw httpError(422, 'Model reply was not valid JSON');
  }
}

async function upstreamMessage(res) {
  try {
    const body = await res.json();
    if (typeof body?.error?.message === 'string') return body.error.message.slice(0, 300);
  } catch { /* fall through */ }
  try {
    return String(await res.text()).slice(0, 300);
  } catch {
    return 'no details';
  }
}

/** One vision chat-completions call that must answer in the extraction JSON schema. */
export async function chatCompletionsExtract({ url, headers = {}, model, images, fetch: fetchFn = globalThis.fetch, timeoutMs = 120000 }) {
  const body = {
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Extract the structured data from these document pages.' },
          ...images.flatMap((img, i) => [
            { type: 'text', text: `Page ${i + 1}:` },
            { type: 'image_url', image_url: { url: `data:${img.mediaType};base64,${img.data}`, detail: 'high' } },
          ]),
        ],
      },
    ],
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'record_extraction', schema: EXTRACTION_SCHEMA, strict: true },
    },
  };
  if (model) body.model = model;

  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(httpError(504, `Model service did not answer within ${timeoutMs} ms`));
      controller.abort();
    }, timeoutMs);
  });
  try {
    const res = await Promise.race([
      fetchFn(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify(body),
        signal: controller.signal,
      }),
      timeout,
    ]);
    if (!res.ok) {
      const message = await Promise.race([upstreamMessage(res), timeout]);
      const status = res.status === 429 || res.status >= 500 ? res.status : 502;
      throw httpError(status, `Model service error (${res.status}): ${message}`);
    }
    const payload = await Promise.race([res.json(), timeout]);
    return parseReply(payload?.choices?.[0]?.message?.content);
  } finally {
    clearTimeout(timer);
  }
}
