import { t } from './i18n.js';

// Parses the link shown (and QR-coded) on the PC page: https://<host>/phone.html?s=<session>#k=<key>.
const SESSION = /^[A-Za-z0-9_-]{16,64}$/;
const KEY = /^[A-Za-z0-9_-]{43}$/;

/**
 * @param {unknown} text pasted or scanned text
 * @param {{host: string}} here the host this app is served from; links from other servers are refused
 * @returns {{ok: true, session: string, key: string} | {ok: false, error: string}}
 */
export function parsePairingLink(text, { host }) {
  const notALink = { ok: false, error: t('err.notALink') };
  if (typeof text !== 'string') return notALink;
  let url;
  try {
    url = new URL(text.trim());
  } catch {
    return notALink;
  }
  const session = url.searchParams.get('s');
  const key = new URLSearchParams(url.hash.slice(1)).get('k');
  if (!SESSION.test(session ?? '') || !KEY.test(key ?? '')) return notALink;
  if (url.host !== host) {
    return { ok: false, error: t('err.otherServer') };
  }
  return { ok: true, session, key };
}
