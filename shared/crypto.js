// AES-GCM helpers for browser and Node (globalThis.crypto, no Buffer).
// Payload = base64url( iv(12 bytes) || ciphertext+tag ).

const IV_BYTES = 12;
const TAG_BYTES = 16;

function toBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text) {
  if (typeof text !== 'string' || !/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('Invalid base64url');
  const padded = text.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(text.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function subtle() {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error('Encryption needs a secure page: open this app over HTTPS (or on localhost).');
  return s;
}

function importKey(keyB64u, usage) {
  const raw = fromBase64Url(keyB64u);
  if (raw.length !== 32) throw new Error('Key must be 32 bytes');
  return subtle().importKey('raw', raw, 'AES-GCM', false, [usage]);
}

export async function generateKey() {
  return toBase64Url(globalThis.crypto.getRandomValues(new Uint8Array(32)));
}

export async function encryptJson(keyB64u, obj) {
  const key = await importKey(keyB64u, 'encrypt');
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const data = new TextEncoder().encode(JSON.stringify(obj));
  const cipher = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, data));
  const out = new Uint8Array(IV_BYTES + cipher.length);
  out.set(iv);
  out.set(cipher, IV_BYTES);
  return toBase64Url(out);
}

/** Throws on a wrong key, a tampered payload or malformed input. */
export async function decryptJson(keyB64u, payload) {
  const bytes = fromBase64Url(payload);
  if (bytes.length < IV_BYTES + TAG_BYTES) throw new Error('Payload too short');
  const key = await importKey(keyB64u, 'decrypt');
  const plain = await subtle().decrypt(
    { name: 'AES-GCM', iv: bytes.subarray(0, IV_BYTES) },
    key,
    bytes.subarray(IV_BYTES),
  );
  return JSON.parse(new TextDecoder().decode(plain));
}
