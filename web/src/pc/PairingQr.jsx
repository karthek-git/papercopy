import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { copyText } from '../lib/clipboard.js';
import { t } from '@shared/i18n.js';
import Icon from '../ui/Icon.jsx';

/** QR is rendered in the browser so the key in the URL never goes to the server. */
export default function PairingQr({ phoneUrl }) {
  const [src, setSrc] = useState(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let live = true;
    if (!phoneUrl) return undefined;
    QRCode.toString(phoneUrl, { type: 'svg', margin: 1, width: 280 }).then((svg) => {
      if (live) setSrc(`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`);
    });
    return () => { live = false; };
  }, [phoneUrl]);

  async function copyLink() {
    setCopied(await copyText(phoneUrl));
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <section className="card" style={{ justifyItems: 'center', textAlign: 'center', gap: 12 }}>
      <h2>{t('pc.pairTitle')}</h2>
      <p className="supporting">{t('pc.pairText')}</p>
      <div className="qr">
        {src ? <img src={src} alt={t('pc.qrAlt')} width="280" height="280" /> : <p className="muted">{t('pc.preparing')}</p>}
      </div>
      <div style={{ width: '100%', display: 'grid', gap: 8 }}>
        <div className="progress" aria-hidden="true" />
        <p className="muted">{t('pc.waiting')}</p>
      </div>
      <p style={{ width: '100%' }}><code data-testid="phone-url" className="url">{phoneUrl}</code></p>
      <button type="button" className="btn btn--outlined btn--small btn--icon-lead" onClick={copyLink} disabled={!phoneUrl}>
        <Icon name={copied ? 'check' : 'copy'} size={18} />{copied ? t('common.copied') : t('pc.copyLink')}
      </button>
    </section>
  );
}
