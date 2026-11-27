// Bridge to the native iOS shell (Stage 2). Absent in plain browsers, where everything returns false.

const DEFAULT_TTL_SEC = 900;
const MAX_ITEMS = 200;

const handler = () => globalThis.webkit?.messageHandlers?.keyboardBridge;

export function isNative() {
  return typeof handler()?.postMessage === 'function';
}

function post(message) {
  if (!isNative()) return false;
  try {
    handler().postMessage(message);
    return true;
  } catch {
    return false;
  }
}

/** Hands items to the custom keyboard. They expire on the phone after ttlSec seconds. */
export function sendToKeyboard(items, ttlSec = DEFAULT_TTL_SEC) {
  if (!Array.isArray(items) || items.length > MAX_ITEMS) return false;
  return post({ type: 'set', items, expiresAt: new Date(Date.now() + ttlSec * 1000).toISOString() });
}

export function clearKeyboard() {
  return post({ type: 'clear' });
}

// --- Native document scanner (VisionKit in the iOS shell) ---

const MAX_SCAN_PAGES = 20;
const scannerHandler = () => globalThis.webkit?.messageHandlers?.documentScanner;

export function isNativeScanner() {
  return typeof scannerHandler()?.postMessage === 'function';
}

/**
 * Opens Apple's document scanner and returns the scanned pages as JPEGs ({mediaType, data base64}).
 * Resolves with [] when the user cancels. Rejects with a readable message otherwise.
 */
export async function scanWithNativeScanner() {
  if (!isNativeScanner()) throw new Error('The iPhone scanner is not available here');
  let reply;
  try {
    reply = await scannerHandler().postMessage({ type: 'scan', maxEdge: 2000 });
  } catch (error) {
    throw new Error(String(error?.message ?? error));
  }
  const valid = Array.isArray(reply)
    && reply.length <= MAX_SCAN_PAGES
    && reply.every((p) => p && p.mediaType === 'image/jpeg' && typeof p.data === 'string' && p.data !== '');
  if (!valid) throw new Error('The scanner returned something unexpected');
  return reply.map(({ mediaType, data }) => ({ mediaType, data }));
}
