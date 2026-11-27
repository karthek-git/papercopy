import { useCallback, useState } from 'react';
import { parsePairingLink } from '@shared/pairing.js';

const SESSION = /^[A-Za-z0-9_-]{16,64}$/;
const KEY = /^[A-Za-z0-9_-]{43}$/;

function read() {
  const session = new URLSearchParams(window.location.search).get('s');
  const key = new URLSearchParams(window.location.hash.slice(1)).get('k');
  return SESSION.test(session ?? '') && KEY.test(key ?? '') ? { session, key } : { session: null, key: null };
}

/** Reads the session from ?s= and the key from #k= (the key never leaves the browser). */
export function usePairing() {
  const [state, setState] = useState(read);
  const forget = useCallback(() => {
    setState({ session: null, key: null });
    window.history.replaceState(null, '', window.location.pathname);
  }, []);
  /** Pairs from a pasted or scanned link. Returns an error message, or null on success. */
  const pairFromLink = useCallback((text) => {
    const result = parsePairingLink(text, { host: window.location.host });
    if (!result.ok) return result.error;
    setState({ session: result.session, key: result.key });
    return null;
  }, []);
  return { ...state, paired: Boolean(state.session && state.key), forget, pairFromLink };
}
