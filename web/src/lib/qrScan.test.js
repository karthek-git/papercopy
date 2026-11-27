import QRCode from 'qrcode';
import { decodeQr } from './qrScan.js';

/** Renders a QR code into RGBA pixels (black modules on white, with a quiet zone). */
function render(text, scale = 6, quiet = 4) {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const n = qr.modules.size;
  const size = (n + quiet * 2) * scale;
  const data = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let row = 0; row < n; row += 1) {
    for (let col = 0; col < n; col += 1) {
      if (!qr.modules.get(row, col)) continue;
      for (let dy = 0; dy < scale; dy += 1) {
        for (let dx = 0; dx < scale; dx += 1) {
          const i = (((row + quiet) * scale + dy) * size + (col + quiet) * scale + dx) * 4;
          data[i] = 0; data[i + 1] = 0; data[i + 2] = 0;
        }
      }
    }
  }
  return { data, width: size, height: size };
}

describe('decodeQr', () => {
  it('reads back the text of a QR code, including a pairing link with a #fragment', () => {
    const text = `https://10.39.4.196:3000/phone.html?s=${'a'.repeat(24)}#k=${'B'.repeat(43)}`;
    const { data, width, height } = render(text);
    expect(decodeQr(data, width, height)).toBe(text);
  });

  it('returns null when there is no QR code', () => {
    const blank = new Uint8ClampedArray(200 * 200 * 4).fill(255);
    expect(decodeQr(blank, 200, 200)).toBeNull();
  });
});
