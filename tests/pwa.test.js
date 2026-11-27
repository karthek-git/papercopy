import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

const root = new URL('../web/', import.meta.url);
const manifest = () => JSON.parse(readFileSync(new URL('public/manifest.webmanifest', root), 'utf8'));
const pngSize = (file) => {
  const b = readFileSync(new URL(`public${file}`, root));
  assert.equal(b.subarray(1, 4).toString('latin1'), 'PNG', `${file} is a PNG`);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};

test('the manifest makes the phone page an installable standalone app that starts unpaired', () => {
  const m = manifest();
  assert.equal(m.name, 'Paper-to-PC');
  assert.equal(m.display, 'standalone');
  assert.equal(m.start_url, '/phone.html');
  assert.ok(!m.start_url.includes('?') && !m.start_url.includes('#'), 'the start URL carries no pairing data');
  assert.match(m.theme_color, /^#[0-9a-f]{6}$/i);
  assert.match(m.background_color, /^#[0-9a-f]{6}$/i);
});

test('the manifest lists 192 and 512 pixel icons and a maskable one, and the files exist with those sizes', () => {
  const { icons } = manifest();
  for (const size of [192, 512]) {
    const icon = icons.find((i) => i.sizes === `${size}x${size}` && !i.purpose);
    assert.ok(icon, `${size}px icon listed`);
    assert.deepEqual(pngSize(icon.src), [size, size]);
  }
  const maskable = icons.find((i) => i.purpose === 'maskable');
  assert.ok(maskable, 'maskable icon listed');
  assert.deepEqual(pngSize(maskable.src), [512, 512]);
});

test('the iPhone home-screen icon exists at 180x180', () => {
  assert.ok(existsSync(new URL('public/icons/apple-touch-icon.png', root)));
  assert.deepEqual(pngSize('/icons/apple-touch-icon.png'), [180, 180]);
});

test('the phone page links the manifest and the touch icon, and the PC page does not need to', () => {
  const html = readFileSync(new URL('phone.html', root), 'utf8');
  assert.match(html, /rel="manifest" href="\/manifest\.webmanifest"/);
  assert.match(html, /rel="apple-touch-icon" href="\/icons\/apple-touch-icon\.png"/);
  assert.match(html, /name="apple-mobile-web-app-title" content="Paper-to-PC"/);
});

const lightToken = (name) => {
  const css = readFileSync(new URL('src/theme.css', root), 'utf8');
  const lightBlock = css.slice(css.indexOf(':root {'), css.indexOf('@media'));
  return lightBlock.match(new RegExp(`--md-sys-color-${name}: (#[0-9a-f]{6});`, 'i'))?.[1].toLowerCase();
};

test('the manifest and browser colours match the theme (primary and surface), so the app chrome follows the brand colour', () => {
  const m = manifest();
  assert.equal(m.theme_color.toLowerCase(), lightToken('primary'));
  assert.equal(m.background_color.toLowerCase(), lightToken('surface'));
  for (const file of ['phone.html', 'pc.html']) {
    const html = readFileSync(new URL(file, root), 'utf8');
    assert.match(html, new RegExp(`name="theme-color" content="${lightToken('primary')}"`, 'i'), file);
  }
});

test('the home-screen icon uses the theme primary colour as its background', () => {
  // Pixel (2,2) of the full-bleed 180px iOS icon is the background colour.
  const png = readFileSync(new URL('public/icons/apple-touch-icon.png', root));
  let offset = 8;
  const idat = [];
  let width; let channels;
  while (offset < png.length) {
    const len = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString('latin1');
    const body = png.subarray(offset + 8, offset + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); channels = { 2: 3, 6: 4 }[body[9]]; }
    if (type === 'IDAT') idat.push(body);
    offset += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels + 1;
  // Row 2 uses filter byte raw[2*stride]; icons from PIL use filter 0-4, so reconstruct only when needed.
  const y = 2;
  const rowFilter = raw[y * stride];
  assert.ok([0, 1, 2, 3, 4].includes(rowFilter));
  const hex = (r, g, b) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  // Decode rows 0..2 with the PNG filters to get an exact pixel.
  const rows = [];
  for (let row = 0; row <= y; row += 1) {
    const f = raw[row * stride];
    const line = Buffer.from(raw.subarray(row * stride + 1, (row + 1) * stride));
    for (let i = 0; i < line.length; i += 1) {
      const a = i >= channels ? line[i - channels] : 0;
      const b = row > 0 ? rows[row - 1][i] : 0;
      const c = i >= channels && row > 0 ? rows[row - 1][i - channels] : 0;
      const paeth = () => { const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };
      if (f === 1) line[i] = (line[i] + a) & 255;
      else if (f === 2) line[i] = (line[i] + b) & 255;
      else if (f === 3) line[i] = (line[i] + ((a + b) >> 1)) & 255;
      else if (f === 4) line[i] = (line[i] + paeth()) & 255;
    }
    rows.push(line);
  }
  const px = rows[y].subarray(2 * channels, 2 * channels + 3);
  assert.equal(hex(px[0], px[1], px[2]), lightToken('primary'));
});
