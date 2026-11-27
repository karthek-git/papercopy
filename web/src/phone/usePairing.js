import { useCallback, useState } from 'react';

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
  return { ...state, paired: Boolean(state.session && state.key), forget };
}
