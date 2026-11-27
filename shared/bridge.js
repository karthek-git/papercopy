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
