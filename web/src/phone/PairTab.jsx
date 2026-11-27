import { useEffect, useRef, useState } from 'react';
import { startQrScanner } from '../lib/qrScan.js';
import { t } from '@shared/i18n.js';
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
            <h2>{t('pair.pairedTitle')}</h2>
            <p className="muted">{t('pair.pairedText')}</p>
          </div>
        </div>
        <p className="supporting">{t('pair.pairedNote')}</p>
        <button type="button" className="btn btn--outlined" style={{ marginTop: 12 }} onClick={onDisconnect}>{t('pair.disconnect')}</button>
      </section>
    );
  }

  return (
    <section className="card">
      <div className="card__header">
        <span className="avatar" aria-hidden="true"><Icon name="qr" /></span>
        <div className="card__title">
          <h2>{t('pair.notPairedTitle')}</h2>
          <p className="muted">{t('pair.optional')}</p>
        </div>
      </div>
      <p className="supporting">{t('pair.intro')}</p>
      <div ref={stage} className="pairscan" hidden={!scanning} />
      {!scanning ? (
        <button type="button" className="btn btn--tonal btn--block btn--icon-lead" style={{ marginTop: 12 }} onClick={scan}>
          <Icon name="qr" size={18} />{t('pair.scanQr')}
        </button>
      ) : (
        <button type="button" className="btn btn--text" onClick={stopScanner}>{t('pair.stop')}</button>
      )}
      <label className="field" style={{ marginTop: 16 }}>
        <span>{t('pair.orPaste')}</span>
        <input
          type="text"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck="false"
          value={link}
          onChange={(e) => { setLink(e.target.value); setError(null); }}
          aria-label={t('pair.linkLabel')}
          placeholder="https://…/phone.html?s=…"
        />
      </label>
      {error && <p className="error-text" role="alert">{error}</p>}
      <button type="button" className="btn btn--filled" onClick={() => submit(link)} disabled={link.trim() === ''}>{t('pair.submit')}</button>
    </section>
  );
}
