import { useEffect, useRef, useState } from 'react';
import { startQrScanner } from '../lib/qrScan.js';
import { useModal } from '../ui/useModal.js';
import Icon from '../ui/Icon.jsx';

/** Pair with a PC after the pages are already scanned: read the PC's QR code or paste its link. */
export default function PairDialog({ onPair, onClose }) {
  const ref = useRef(null);
  const stage = useRef(null);
  const scanner = useRef(null);
  const lastBad = useRef('');
  const [link, setLink] = useState('');
  const [error, setError] = useState(null);
  const [scanning, setScanning] = useState(false);
  useModal(ref);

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

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-label="Pair with a PC"
      onCancel={(e) => { e.preventDefault(); stopScanner(); onClose(); }}
    >
      <h2>Pair with a PC</h2>
      <p>Open the Paper-to-PC page on the PC, then scan its QR code or paste its link.</p>
      <div ref={stage} className="pairscan" hidden={!scanning} />
      {!scanning && (
        <button type="button" className="btn btn--tonal btn--block btn--icon-lead" onClick={scan}>
          <Icon name="qr" size={18} />Scan the QR code
        </button>
      )}
      <label className="field">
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
      <div className="dialog__actions">
        <button type="button" className="btn btn--text" onClick={() => { stopScanner(); onClose(); }}>Cancel</button>
        <button type="button" className="btn btn--text" onClick={() => submit(link)} disabled={link.trim() === ''}>Pair</button>
      </div>
    </dialog>
  );
}
