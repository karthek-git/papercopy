import { useEffect, useRef, useState } from 'react';
import { startQrScanner } from '../lib/qrScan.js';
import Icon from '../ui/Icon.jsx';

/** The PC tab: pair with the hospital PC (scan its QR code or paste its link), or disconnect. Independent of scanning. */
export default function PairTab({ paired, onPair, onDisconnect }) {
  const stage = useRef(null);
  const scanner = useRef(null);
  const lastBad = useRef('');
  const [link, setLink] = useState('');
  const [error, setError] = useState(null);
  const [scanning, setScanning] = useState(false);

  function stopScanner() {
    scanner.current?.stop();
    scanner.current = null;
    setScanning(false);
  }
  useEffect(() => stopScanner, []);

  function submit(text) {
    const problem = onPair(text);
    if (problem) {
      setError(problem);
      return false;
    }
    stopScanner();
    setLink('');
    return true;
  }

  async function scan() {
    setError(null);
    setScanning(true);
    try {
      scanner.current = await startQrScanner({
        container: stage.current,
        onText: (text) => {
          if (text === lastBad.current) return; // keep scanning, but do not repeat the same message
          if (!submit(text)) lastBad.current = text;
        },
      });
    } catch (e) {
      setError(e.message);
      setScanning(false);
    }
  }

  if (paired) {
    return (
      <section className="card">
        <div className="card__header">
          <span className="avatar" aria-hidden="true"><Icon name="check" /></span>
          <div className="card__title">
            <h2>Paired with a PC</h2>
            <p className="muted">You can send confirmed results to the PC.</p>
          </div>
        </div>
        <p className="supporting">The pairing stays in this app's memory only. It ends when you disconnect or close the app.</p>
        <button type="button" className="btn btn--outlined" style={{ marginTop: 12 }} onClick={onDisconnect}>Disconnect</button>
      </section>
    );
  }

  return (
    <section className="card">
      <div className="card__header">
        <span className="avatar" aria-hidden="true"><Icon name="qr" /></span>
        <div className="card__title">
          <h2>Not paired with a PC</h2>
          <p className="muted">Optional. Scanning and copying work without it.</p>
        </div>
      </div>
      <p className="supporting">Open the Paper-to-PC page on the hospital PC, then scan its QR code or paste its link.</p>
      <div ref={stage} className="pairscan" hidden={!scanning} />
      {!scanning ? (
        <button type="button" className="btn btn--tonal btn--block btn--icon-lead" style={{ marginTop: 12 }} onClick={scan}>
          <Icon name="qr" size={18} />Scan the QR code
        </button>
      ) : (
        <button type="button" className="btn btn--text" onClick={stopScanner}>Stop scanning</button>
      )}
      <label className="field" style={{ marginTop: 16 }}>
        <span>Or paste the link</span>
        <input
          type="text"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck="false"
          value={link}
          onChange={(e) => { setLink(e.target.value); setError(null); }}
          aria-label="Pairing link"
          placeholder="https://…/phone.html?s=…"
        />
      </label>
      {error && <p className="error-text" role="alert">{error}</p>}
      <button type="button" className="btn btn--filled" onClick={() => submit(link)} disabled={link.trim() === ''}>Pair</button>
    </section>
  );
}
