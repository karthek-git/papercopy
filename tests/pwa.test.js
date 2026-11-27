import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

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
