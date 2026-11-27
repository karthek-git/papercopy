import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import App from './App.jsx';
import fixture from '../../../fixtures/demo-extraction.json';
import { decryptJson, generateKey } from '@shared/crypto.js';

vi.mock('../lib/api.js', () => ({
  fetchHealth: vi.fn().mockResolvedValue({ ok: true, provider: 'demo' }),
  extract: vi.fn(),
}));
vi.mock('../lib/resizeImage.js', () => ({
  resizeImage: vi.fn().mockResolvedValue({ mediaType: 'image/jpeg', data: 'QUJD', previewUrl: 'blob:x' }),
}));
vi.mock('../lib/clipboard.js', () => ({ copyText: vi.fn().mockResolvedValue(true) }));
import { extract } from '../lib/api.js';
import { copyText } from '../lib/clipboard.js';

const SESSION = 'abcdefghijklmnopqrstuvwx';
const patients = () => structuredClone(fixture).patients.map((p, i) => ({ ...p, id: `p${i + 1}` }));

async function readDocuments() {
  const input = document.querySelector('input[type="file"]');
  fireEvent.change(input, { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } });
  fireEvent.click(await screen.findByRole('button', { name: /read documents/i }));
  await screen.findByText('Walter Brunnhuber');
}

beforeEach(() => {
  extract.mockReset();
  extract.mockResolvedValue({ patients: patients(), provider: 'demo' });
  copyText.mockClear();
  window.history.replaceState(null, '', '/phone.html');
});

async function addFiles(count) {
  const input = document.querySelector('input[type="file"]');
  const files = Array.from({ length: count }, (_, i) => new File([`x${i}`], `a${i}.jpg`, { type: 'image/jpeg' }));
  fireEvent.change(input, { target: { files } });
  await waitFor(() => expect(screen.getAllByAltText(/^Page \d+$/).length).toBe(count));
}

describe('background extraction in batches', () => {
  it('sends 3 pages as soon as they are added and the rest when reading finishes, with page offsets', async () => {
    render(<App />);
    await addFiles(4);
    await waitFor(() => expect(extract).toHaveBeenCalledTimes(1));
    expect(extract.mock.calls[0][0]).toHaveLength(3);
    expect(extract.mock.calls[0][1]).toEqual({ pageOffset: 0 });
    fireEvent.click(screen.getByRole('button', { name: /read documents/i }));
    await screen.findByText('Walter Brunnhuber');
    expect(extract).toHaveBeenCalledTimes(2);
    expect(extract.mock.calls[1][0]).toHaveLength(1);
    expect(extract.mock.calls[1][1]).toEqual({ pageOffset: 3 });
    expect(screen.getAllByRole('region', { name: /Walter Brunnhuber/ })).toHaveLength(1);
    expect(screen.getByText('Anton Sedlmair')).toBeTruthy();
  });

  it('shows a failed batch with its message and recovers when reading is retried', async () => {
    extract.mockReset();
    extract.mockRejectedValueOnce(new Error('Rate limit')).mockResolvedValue({ patients: patients(), provider: 'demo' });
    render(<App />);
    await addFiles(1);
    fireEvent.click(screen.getByRole('button', { name: /read documents/i }));
    expect(await screen.findByText(/rate limit/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /retry reading/i }));
    expect(await screen.findByText('Walter Brunnhuber')).toBeTruthy();
    expect(extract).toHaveBeenCalledTimes(2);
  });

  it('opens the live scanner from the Scan with camera button and returns to the file picker when no camera is available', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /scan with camera/i }));
    expect(await screen.findByText(/no camera available|needs https/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /use the file picker/i }));
    expect(screen.getByRole('button', { name: /scan with camera/i })).toBeTruthy();
  });
});

describe('native iPhone scanner', () => {
  afterEach(() => { delete globalThis.webkit; });

  it('shows no scanner button in a plain browser', () => {
    render(<App />);
    expect(screen.queryByRole('button', { name: /scan with iphone scanner/i })).toBeNull();
  });

  it('feeds the scanned pages into the same reading pipeline and goes straight to review', async () => {
    globalThis.webkit = { messageHandlers: { documentScanner: { postMessage: async () => [{ mediaType: 'image/jpeg', data: 'QUJD' }, { mediaType: 'image/jpeg', data: 'REVG' }] } } };
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /scan with iphone scanner/i }));
    expect(await screen.findByText('Walter Brunnhuber')).toBeTruthy();
    expect(extract).toHaveBeenCalledTimes(1);
    expect(extract.mock.calls[0][0].map((i) => i.data)).toEqual(['QUJD', 'REVG']);
    expect(extract.mock.calls[0][1]).toEqual({ pageOffset: 0 });
  });

  it('a cancelled native scan stays on the capture screen', async () => {
    globalThis.webkit = { messageHandlers: { documentScanner: { postMessage: async () => [] } } };
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /scan with iphone scanner/i }));
    await waitFor(() => expect(screen.getByRole('button', { name: /scan with iphone scanner/i })).toBeTruthy());
    expect(extract).not.toHaveBeenCalled();
    expect(screen.queryByText('Walter Brunnhuber')).toBeNull();
  });

  it('shows the scanner error on the capture screen', async () => {
    globalThis.webkit = { messageHandlers: { documentScanner: { postMessage: async () => { throw 'Scanning is not supported on this device'; } } } };
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /scan with iphone scanner/i }));
    expect(await screen.findByText(/not supported on this device/i)).toBeTruthy();
  });
});

describe('phone App without a pairing', () => {
  it('shows both patients as separate cards, a Pair with a PC button instead of a send button, and copy works', async () => {
    render(<App />);
    expect(await screen.findByText(/reading documents with: demo/i)).toBeTruthy();
    await readDocuments();
    expect(screen.getByText('Anton Sedlmair')).toBeTruthy();
    expect(screen.getByRole('button', { name: /pair with a pc/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /confirm and send/i })).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: /^copy$/i })[0]);
    expect(copyText).toHaveBeenCalledTimes(1);
  });

  it('shows the allergy conflict in the Please check box for Brunnhuber', async () => {
    render(<App />);
    await readDocuments();
    expect(screen.getByRole('heading', { name: 'Please check' })).toBeTruthy();
    expect(screen.getByText(/documents disagree about allergies/i)).toBeTruthy();
  });

  it('shows an error and stays on capture when extraction fails', async () => {
    extract.mockRejectedValue(new Error('Rate limit'));
    render(<App />);
    const input = document.querySelector('input[type="file"]');
    fireEvent.change(input, { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } });
    fireEvent.click(await screen.findByRole('button', { name: /read documents/i }));
    expect(await screen.findByText(/rate limit/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /retry reading/i })).toBeTruthy();
  });
});

describe('demo mode warning', () => {
  it('warns on the review screen that the results are sample data when the provider is demo', async () => {
    render(<App />);
    await readDocuments();
    expect(screen.getByRole('alert').textContent).toMatch(/demo mode.*sample data.*not read from your photos/i);
  });

  it('shows no such warning for a real provider', async () => {
    const { fetchHealth } = await import('../lib/api.js');
    fetchHealth.mockResolvedValueOnce({ ok: true, provider: 'azure' });
    render(<App />);
    await readDocuments();
    expect(screen.queryByText(/sample data/i)).toBeNull();
  });
});

describe('pairing later, inside the app', () => {
  const KEY = 'A'.repeat(43);
  const SESSION = 'abcdefghijklmnopqrstuvwx';
  const link = (host = window.location.host) => `http://${host}/phone.html?s=${SESSION}#k=${KEY}`;

  async function openPairDialog() {
    render(<App />);
    await readDocuments();
    fireEvent.click(screen.getByRole('button', { name: /pair with a pc/i }));
    return screen.findByRole('dialog', { name: /pair with a pc/i });
  }

  it('opens a pairing dialog, accepts a pasted link from this server and then offers to send', async () => {
    const dialog = await openPairDialog();
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: link() } });
    fireEvent.click(within(dialog).getByRole('button', { name: /^pair$/i }));
    expect(await screen.findByRole('button', { name: /confirm and send to pc/i })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: /pair with a pc/i })).toBeNull();
  });

  it('refuses a link from another server and keeps the dialog open with the reason', async () => {
    const dialog = await openPairDialog();
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: link('evil.example.com') } });
    fireEvent.click(within(dialog).getByRole('button', { name: /^pair$/i }));
    expect(await within(dialog).findByText(/another server/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /confirm and send to pc/i })).toBeNull();
  });

  it('refuses text that is not a pairing link', async () => {
    const dialog = await openPairDialog();
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'hello' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /^pair$/i }));
    expect(await within(dialog).findByText(/pairing link/i)).toBeTruthy();
  });

  it('Cancel closes the dialog without pairing', async () => {
    const dialog = await openPairDialog();
    fireEvent.click(within(dialog).getByRole('button', { name: /cancel/i }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: /pair with a pc/i })).toBeTruthy();
  });

  it('the app works without ever pairing: copy still works and nothing mentions a missing PC as an error', async () => {
    render(<App />);
    await readDocuments();
    expect(screen.queryByRole('alert', { name: /not paired/i })).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: /^copy$/i })[0]);
    expect(copyText).toHaveBeenCalled();
  });
});

describe('phone App with a pairing', () => {
  it('encrypts only the ticked items, sends them over the relay, then forgets the key', async () => {
    const key = await generateKey();
    window.history.replaceState(null, '', `/phone.html?s=${SESSION}#k=${key}`);
    const sent = [];
    class FakeWebSocket {
      constructor(url) { this.url = url; sent.urls = [...(sent.urls ?? []), url]; setTimeout(() => this.onopen?.(), 0); }
      send(data) { sent.push(data); }
      close() { setTimeout(() => this.onclose?.({ code: 1000 }), 0); }
    }
    vi.stubGlobal('WebSocket', FakeWebSocket);
    const bridgeMessages = [];
    globalThis.webkit = { messageHandlers: { keyboardBridge: { postMessage: (m) => bridgeMessages.push(m) } } };

    render(<App />);
    await readDocuments();
    fireEvent.click(screen.getByRole('button', { name: /confirm and send to pc/i }));
    expect(await screen.findByText('Sent. The photos and results were cleared from this page.')).toBeTruthy();

    expect(sent.urls[0]).toMatch(/\/relay\?session=abcdefghijklmnopqrstuvwx&role=phone$/);
    expect(sent).toHaveLength(1);
    const payload = await decryptJson(key, sent[0]);
    expect(payload.patients.map((p) => p.name)).toEqual(['Walter Brunnhuber', 'Anton Sedlmair']);
    // low-confidence items (CKD, 0.5) start unticked and must not be sent
    const sedlmair = payload.patients[1];
    expect(sedlmair.diagnoses.some((d) => /CKD/.test(d.text))).toBe(false);
    expect(payload.confirmedIds.p2).toContain('m1');
    expect(payload.provider).toBe('demo');
    expect(window.location.hash).toBe('');
    expect(window.location.search).toBe('');
    expect(bridgeMessages).toContainEqual({ type: 'clear' });
    delete globalThis.webkit;
    vi.unstubAllGlobals();
  });
});
