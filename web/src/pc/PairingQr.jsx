import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/** QR is rendered in the browser so the key in the URL never goes to the server. */
export default function PairingQr({ phoneUrl }) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let live = true;
    if (!phoneUrl) return undefined;
    QRCode.toString(phoneUrl, { type: 'svg', margin: 1, width: 280 }).then((svg) => {
      if (live) setSrc(`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`);
    });
    return () => { live = false; };
  }, [phoneUrl]);

  return (
    <section className="card">
      <h2>Pair the phone</h2>
      <p>Scan this code with the phone camera, or open the link on the phone.</p>
      {src ? <img src={src} alt="QR code to pair the phone" width="280" height="280" /> : <p>Preparing…</p>}
      <p className="muted">Waiting for phone…</p>
      <p><code data-testid="phone-url" className="url">{phoneUrl}</code></p>
    </section>
  );
}
