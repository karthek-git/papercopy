import { t } from '@shared/i18n.js';
/** Sends one encrypted frame to the PC through the relay, then closes. */
export function sendToPc({ session, ciphertext }) {
  return new Promise((resolve, reject) => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/relay?session=${encodeURIComponent(session)}&role=phone`);
    let sent = false;
    ws.onopen = () => {
      ws.send(ciphertext);
      sent = true;
      ws.close();
    };
    ws.onerror = () => reject(new Error(t('err.relay')));
    ws.onclose = () => (sent ? resolve() : reject(new Error(t('err.pcGone'))));
  });
}
