import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { copyText } from '../lib/clipboard.js';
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
      <h2>Pair the phone</h2>
      <p className="supporting">Scan this code with the phone camera, or open the link on the phone.</p>
      <div className="qr">
        {src ? <img src={src} alt="QR code to pair the phone" width="280" height="280" /> : <p className="muted">Preparing…</p>}
      </div>
      <div style={{ width: '100%', display: 'grid', gap: 8 }}>
        <div className="progress" aria-hidden="true" />
        <p className="muted">Waiting for phone…</p>
      </div>
      <p style={{ width: '100%' }}><code data-testid="phone-url" className="url">{phoneUrl}</code></p>
      <button type="button" className="btn btn--outlined btn--small btn--icon-lead" onClick={copyLink} disabled={!phoneUrl}>
        <Icon name={copied ? 'check' : 'copy'} size={18} />{copied ? 'Copied' : 'Copy link'}
      </button>
    </section>
  );
}
