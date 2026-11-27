import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import App from './App.jsx';
import fixture from '../../../fixtures/demo-extraction.json';
import { encryptJson, generateKey } from '@shared/crypto.js';
import { confirmedPayload } from '@shared/review.js';

class FakeWebSocket {
  static instances = [];
  constructor(url) { this.url = url; this.closed = false; FakeWebSocket.instances.push(this); }
  close() { this.closed = true; }
}

const CATEGORIES = ['diagnoses', 'medications', 'allergies', 'followups', 'freetext'];
const patients = () => structuredClone(fixture).patients.map((p, i) => ({ ...p, id: `p${i + 1}` }));
const payloadFor = () => {
  const ps = patients();
  const selected = Object.fromEntries(ps.map((p) => [p.id, CATEGORIES.flatMap((k) => p[k].map((i) => i.id))]));
  return confirmedPayload(ps, selected, {});
};

let fetchMock;
beforeEach(() => {
  FakeWebSocket.instances = [];
  vi.stubGlobal('WebSocket', FakeWebSocket);
  fetchMock = vi.fn(async (url, init) => {
    const json = (body) => ({ ok: true, status: 200, json: async () => body });
    if (String(url).endsWith('/api/config')) return json({ publicUrl: null });
    if (String(url).endsWith('/mock-fhir/_dump')) return json({});
    if (init?.method === 'POST' && String(url).endsWith('/mock-fhir')) return json({ resourceType: 'Bundle' });
    return { ok: false, status: 404, json: async () => ({}) };
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

async function pairing() {
  const code = await screen.findByTestId('phone-url');
  const url = new URL(code.textContent);
  return { session: url.searchParams.get('s'), key: new URLSearchParams(url.hash.slice(1)).get('k'), text: code.textContent };
}
const socket = () => FakeWebSocket.instances.at(-1);
const deliver = (data) => act(async () => { await socket().onmessage({ data }); });

describe('PC App hardening', () => {
  it('says the page needs HTTPS when crypto.subtle is unavailable, instead of hanging', async () => {
    vi.stubGlobal('crypto', { getRandomValues: (a) => globalThis.crypto?.getRandomValues?.(a) ?? a });
    render(<App />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/HTTPS/);
  });

  it('shows a demo-data warning when the payload came from the demo provider', async () => {
    render(<App />);
    const { key } = await pairing();
    await deliver(await encryptJson(key, { ...payloadFor(), provider: 'demo' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/demo.*sample data/i);
  });

  it('shows no demo warning for a real provider', async () => {
    render(<App />);
    const { key } = await pairing();
    await deliver(await encryptJson(key, { ...payloadFor(), provider: 'azure' }));
    await screen.findByText('Walter Brunnhuber');
    expect(screen.queryByText(/sample data/i)).toBeNull();
  });
});

describe('PC App', () => {
  it('has no header logo', async () => {
    render(<App />);
    await pairing();
    expect(document.querySelector('.top-app-bar__logo')).toBeNull();
  });

  it('shows a QR image and a phone url with the key in the fragment, and never sends the key to the server', async () => {
    render(<App />);
    const { session, key, text } = await pairing();
    expect(text).toMatch(/\/phone\.html\?s=.+#k=.+/);
    expect(session).toHaveLength(24);
    expect(key).toHaveLength(43);
    const qr = await screen.findByAltText(/qr code/i);
    expect(qr.getAttribute('src')).toMatch(/^data:image\/svg\+xml/);
    expect(screen.getByText(/waiting for phone/i)).toBeTruthy();
    expect(socket().url).toMatch(new RegExp(`/relay\\?session=${session}&role=pc$`));
    for (const [url, init] of fetchMock.mock.calls) {
      expect(String(url) + String(init?.body ?? '')).not.toContain(key);
    }
  });

  it('renders both patients for a payload encrypted with the page key', async () => {
    render(<App />);
    const { key } = await pairing();
    await deliver(await encryptJson(key, payloadFor()));
    expect(await screen.findByText('Walter Brunnhuber')).toBeTruthy();
    expect(screen.getByText('Anton Sedlmair')).toBeTruthy();
  });

  it('shows an error and writes nothing for a payload encrypted with another key', async () => {
    render(<App />);
    await pairing();
    await deliver(await encryptJson(await generateKey(), payloadFor()));
    expect(await screen.findByText('Could not decrypt, please rescan')).toBeTruthy();
    expect(fetchMock.mock.calls.some(([url, init]) => init?.method === 'POST' && String(url).endsWith('/mock-fhir'))).toBe(false);
    expect(screen.queryByRole('button', { name: /write to record/i })).toBeNull();
  });

  it('lists confirmed items that are not written to the record', async () => {
    render(<App />);
    const { key } = await pairing();
    await deliver(await encryptJson(key, payloadFor()));
    expect(await screen.findByText(/not written to the record/i)).toBeTruthy();
    expect(screen.getAllByText(/Kreatinin und Kalium/).length).toBeGreaterThan(0);
  });

  it('writes one bundle per patient and shows the result', async () => {
    render(<App />);
    const { key } = await pairing();
    await deliver(await encryptJson(key, payloadFor()));
    fireEvent.click(await screen.findByRole('button', { name: /write to record/i }));
    expect(await screen.findByText(/written to the record/i)).toBeTruthy();
    const posts = fetchMock.mock.calls.filter(([url, init]) => init?.method === 'POST' && String(url).endsWith('/mock-fhir'));
    expect(posts).toHaveLength(2);
    expect(JSON.parse(posts[0][1].body).resourceType).toBe('Bundle');
  });

  it('closes the socket when it unmounts', async () => {
    const { unmount } = render(<App />);
    await pairing();
    const ws = socket();
    unmount();
    expect(ws.closed).toBe(true);
  });

  it('New scan changes the session and closes the old socket', async () => {
    render(<App />);
    const first = await pairing();
    const oldSocket = socket();
    fireEvent.click(await screen.findByRole('button', { name: /new scan/i }));
    await waitFor(() => expect(FakeWebSocket.instances.length).toBe(2));
    const second = await waitFor(async () => {
      const p = await pairing();
      if (p.session === first.session) throw new Error('not rotated yet');
      return p;
    });
    expect(second.key).not.toBe(first.key);
    expect(oldSocket.closed).toBe(true);
  });
});

describe('PC page language', () => {
  afterEach(() => { localStorage.clear(); document.documentElement.lang = 'en'; });
  it('shows German with a German system language and the picker works', () => {
    vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(['de-DE']);
    render(<App />);
    expect(screen.getByText('Klinik-PC')).toBeTruthy();
    expect(screen.getByRole('heading', { name: /telefon verbinden/i })).toBeTruthy();
    fireEvent.click(within(screen.getByRole('group', { name: /sprache/i })).getByRole('button', { name: 'EN' }));
    expect(screen.getByText('Hospital PC')).toBeTruthy();
    vi.restoreAllMocks();
  });
});
