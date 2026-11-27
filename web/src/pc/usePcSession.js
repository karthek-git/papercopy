import { useCallback, useEffect, useRef, useState } from 'react';
import { decryptJson, generateKey } from '@shared/crypto.js';

function validPayload(p) {
  return p && Array.isArray(p.patients) && p.confirmedIds && typeof p.confirmedIds === 'object';
}

/**
 * Creates a pairing session (id + key stay in this browser), listens on the relay,
 * and decrypts what the phone sends. The key only ever appears in the phone URL's #fragment.
 */
export function usePcSession() {
  const [epoch, setEpoch] = useState(0);
  const [state, setState] = useState({ sessionId: null, phoneUrl: null, status: 'waiting', payload: null, error: null });
  const statusRef = useRef('waiting');

  const rotate = useCallback(() => setEpoch((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    let ws = null;
    statusRef.current = 'waiting';
    setState({ sessionId: null, phoneUrl: null, status: 'waiting', payload: null, error: null });

    (async () => {
      if (!globalThis.crypto?.subtle) {
        statusRef.current = 'error';
        setState((s) => ({ ...s, status: 'error', error: 'This page needs HTTPS (or localhost) to encrypt data. Open it over HTTPS.' }));
        return;
      }
      const key = await generateKey();
      const sessionId = (await generateKey()).slice(0, 24);
      let publicUrl = null;
      try {
        publicUrl = (await (await fetch('/api/config')).json()).publicUrl;
      } catch { /* fall back to this page's origin */ }
      if (cancelled) return;

      const base = publicUrl || window.location.origin;
      setState((s) => ({ ...s, sessionId, phoneUrl: `${base}/phone.html?s=${sessionId}#k=${key}` }));

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${window.location.host}/relay?session=${sessionId}&role=pc`);
      const fail = (message) => {
        statusRef.current = 'error';
        setState((s) => ({ ...s, status: 'error', error: message }));
      };
      ws.onmessage = async (event) => {
        try {
          if (typeof event.data !== 'string') throw new Error('unexpected frame');
          const payload = await decryptJson(key, event.data);
          if (!validPayload(payload)) throw new Error('unexpected payload');
          statusRef.current = 'received';
          setState((s) => ({ ...s, status: 'received', payload, error: null }));
        } catch {
          fail('Could not decrypt, please rescan');
        }
      };
      ws.onerror = () => { if (statusRef.current === 'waiting') fail('Could not reach the relay server'); };
      ws.onclose = () => { if (!cancelled && statusRef.current === 'waiting') fail('The connection to the relay was lost, please start a new scan'); };
    })();

    return () => {
      cancelled = true;
      ws?.close();
    };
  }, [epoch]);

  return { ...state, rotate };
}
