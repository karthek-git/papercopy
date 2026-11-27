import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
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
  await screen.findByRole('heading', { name: 'Walter Brunnhuber' });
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

/** Brunnhuber from the fixture (discharge 30.10 on page 1) plus two entries from the later-dated plan (page 4). */
function withOutdatedPlan() {
  const [b] = patients();
  const planItem = (id, substance, strength, status) => ({
    id, text: `${substance} ${strength}`, substance, strength, scheduleRaw: '1-0-1-0', status, change: null, note: null,
    source: { page: 4, bbox: null, handwritten: false }, confidence: 0.9,
  });
  b.medications.push(planItem('plan-apixaban', 'Apixaban', '5 mg', 'unchanged'));
  b.medications.push(planItem('plan-bisoprolol', 'Bisoprolol', '2.5 mg', 'unchanged'));
  return b;
}

describe('reconciliation across documents', () => {
  async function readReconciled() {
    extract.mockReset();
    extract.mockResolvedValue({ patients: [withOutdatedPlan()], provider: 'azure' });
    render(<App />);
    await addFiles(1);
    fireEvent.click(screen.getByRole('button', { name: /read documents/i }));
    await screen.findByRole('heading', { name: 'Walter Brunnhuber' });
    return within(screen.getByRole('region', { name: 'Walter Brunnhuber' }));
  }

  it('puts outdated entries into a collapsed "Earlier or outdated entries" list, unticked', async () => {
    const card = await readReconciled();
    const earlier = card.getByText(/earlier or outdated entries \(2\)/i).closest('details');
    expect(earlier).toBeTruthy();
    expect(earlier.open).toBe(false);
    const inside = within(earlier);
    expect(inside.getByLabelText('Apixaban 5 mg').checked).toBe(false);
    expect(inside.getByLabelText('Bisoprolol 2.5 mg').checked).toBe(false);
    expect(inside.getAllByText(/outdated/i).length).toBeGreaterThan(0);
    expect(inside.getAllByText(/03\.11\.2026 medication plan/i).length).toBeGreaterThan(0);
    // the current entries stay in the main list, ticked
    expect(card.getByLabelText('Apixaban 2.5 mg 1-0-1-0').checked).toBe(true);
  });

  it('shows a please-check note when the later-dated plan disagrees with the discharge letter, but not when it agrees', async () => {
    const card = await readReconciled();
    expect(card.getByText(/apixaban: the 03\.11\.2026 medication plan lists 5 mg/i)).toBeTruthy();
    expect(card.queryByText(/bisoprolol: the 03\.11\.2026/i)).toBeNull();
  });

  it('Copy section and Copy report leave the outdated entries out, and ticking one includes it', async () => {
    const card = await readReconciled();
    const medicationsCopy = card.getAllByRole('button', { name: /^copy section$/i })[1];
    fireEvent.click(medicationsCopy);
    expect(copyText.mock.calls.at(-1)[0]).not.toMatch(/Apixaban 5 mg/);
    fireEvent.click(card.getByRole('button', { name: /^copy report$/i }));
    expect(copyText.mock.calls.at(-1)[0]).not.toMatch(/- Apixaban 5 mg/);
    fireEvent.click(card.getByLabelText('Apixaban 5 mg'));
    fireEvent.click(medicationsCopy);
    expect(copyText.mock.calls.at(-1)[0]).toMatch(/Apixaban 5 mg/);
  });

  it('also collapses repeated diagnoses and outdated follow-ups from older documents', async () => {
    extract.mockReset();
    const [b] = patients();
    const item = (id, text, page) => ({ id, text, source: { page, bbox: null, handwritten: false }, confidence: 0.9 });
    // fixture documents: discharge letter 2026-10-30 (page 1), ER form 2026-10-28 (page 3), plan 2026-11-03 (page 4)
    b.diagnoses.push({ ...item('dx-old', 'Hyperkaliämie, bekannt', 3), certainty: 'confirmed', status: 'active', change: null });
    b.followups.push(item('fu-old', 'Kontrolle von Kreatinin und Kalium in 1 Woche', 3));
    extract.mockResolvedValue({ patients: [b], provider: 'azure' });
    render(<App />);
    await addFiles(1);
    fireEvent.click(screen.getByRole('button', { name: /read documents/i }));
    await screen.findByRole('heading', { name: 'Walter Brunnhuber' });
    const card = within(screen.getByRole('region', { name: 'Walter Brunnhuber' }));
    const lists = card.getAllByText(/earlier or outdated entries \(1\)/i);
    expect(lists.length).toBe(2); // one under Diagnoses, one under Follow-ups
    expect(within(lists[0].closest('details')).getByLabelText('Hyperkaliämie, bekannt').checked).toBe(false);
    expect(within(lists[1].closest('details')).getByLabelText('Kontrolle von Kreatinin und Kalium in 1 Woche').checked).toBe(false);
  });

  it('shows no earlier-entries list when nothing is outdated', async () => {
    extract.mockReset();
    extract.mockResolvedValue({ patients: [patients()[0]], provider: 'azure' });
    render(<App />);
    await addFiles(1);
    fireEvent.click(screen.getByRole('button', { name: /read documents/i }));
    await screen.findByRole('heading', { name: 'Walter Brunnhuber' });
    expect(screen.queryByText(/earlier or outdated entries/i)).toBeNull();
  });
});

describe('copying whole sections and the whole report', () => {
  const card = () => within(screen.getByRole('region', { name: 'Walter Brunnhuber' }));

  it('has no header logo', async () => {
    render(<App />);
    expect(document.querySelector('.top-app-bar__logo')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Paper-to-PC' })).toBeTruthy();
  });

  it('Copy section copies all ticked items of that section, one per line', async () => {
    render(<App />);
    await readDocuments();
    const [diagnoses, medications] = card().getAllByRole('button', { name: /^copy section$/i });
    fireEvent.click(diagnoses);
    expect(copyText).toHaveBeenLastCalledWith('Hyperkaliämie, behoben (resolved)');
    fireEvent.click(medications);
    const text = copyText.mock.calls.at(-1)[0];
    expect(text.split('\n')).toHaveLength(10);
    expect(text).toContain('Apixaban 2.5 mg, 1-0-1-0 (changed: 5 mg -> 2.5 mg)');
    expect(text).toContain('Ramipril 5 mg, 1-0-0-0 (stopped)');
  });

  it('Copy section leaves out items that were unticked and is disabled when nothing is ticked', async () => {
    render(<App />);
    await readDocuments();
    const ramipril = card().getByLabelText('Ramipril 5 mg 1-0-0-0');
    fireEvent.click(ramipril);
    fireEvent.click(card().getAllByRole('button', { name: /^copy section$/i })[1]);
    expect(copyText.mock.calls.at(-1)[0]).not.toContain('Ramipril');
    fireEvent.click(card().getByLabelText('Hyperkaliämie, behoben'));
    expect(card().getAllByRole('button', { name: /^copy section$/i })[0].disabled).toBe(true);
  });

  it('Copy report copies the whole report with the patient header, sections and the please-check notes', async () => {
    render(<App />);
    await readDocuments();
    fireEvent.click(card().getByRole('button', { name: /^copy report$/i }));
    const text = copyText.mock.calls.at(-1)[0];
    expect(text.startsWith('Walter Brunnhuber, born 1946-03-04\n\nDiagnoses\n- Hyperkaliämie, behoben (resolved)')).toBe(true);
    expect(text).toContain('\n\nMedications\n- Sacubitril/Valsartan 24/26 mg, 1-0-1-0 (new)');
    expect(text).toContain('\n\nAllergies\n- jodhaltiges Kontrastmittel\n\n');
    expect(text).not.toContain('- keine bekannt'); // the allergy list lacks it; the please-check note still quotes it
    expect(text).toContain('\n\nPlease check\n- Documents disagree about allergies');
    expect(text).not.toContain('Anton Sedlmair');
  });

  it('does not pre-tick "keine bekannt" next to a documented allergy, marks it, and lets the doctor tick it', async () => {
    render(<App />);
    await readDocuments();
    const none = card().getByLabelText('keine bekannt');
    expect(none.checked).toBe(false);
    expect(card().getByText(/contradicts documented allergy: jodhaltiges kontrastmittel/i)).toBeTruthy();
    expect(card().getByLabelText('jodhaltiges Kontrastmittel').checked).toBe(true);
    fireEvent.click(none);
    fireEvent.click(card().getByRole('button', { name: /^copy report$/i }));
    expect(copyText.mock.calls.at(-1)[0]).toContain('- keine bekannt');
  });

  it('shows Copied on the report button after copying', async () => {
    render(<App />);
    await readDocuments();
    fireEvent.click(card().getByRole('button', { name: /^copy report$/i }));
    expect(await card().findByRole('button', { name: /^copied$/i })).toBeTruthy();
  });
});

describe('background extraction in batches', () => {
  it('sends 3 pages as soon as they are added and the rest when reading finishes, with page offsets', async () => {
    render(<App />);
    await addFiles(4);
    await waitFor(() => expect(extract).toHaveBeenCalledTimes(1));
    expect(extract.mock.calls[0][0]).toHaveLength(3);
    expect(extract.mock.calls[0][1]).toEqual({ pageOffset: 0 });
    fireEvent.click(screen.getByRole('button', { name: /read documents/i }));
    await screen.findByRole('heading', { name: 'Walter Brunnhuber' });
    expect(extract).toHaveBeenCalledTimes(2);
    expect(extract.mock.calls[1][0]).toHaveLength(1);
    expect(extract.mock.calls[1][1]).toEqual({ pageOffset: 3 });
    expect(screen.getAllByRole('region', { name: /Walter Brunnhuber/ })).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Anton Sedlmair' })).toBeTruthy();
  });

  it('shows a failed batch with its message and recovers when reading is retried', async () => {
    extract.mockReset();
    extract.mockRejectedValueOnce(new Error('Rate limit')).mockResolvedValue({ patients: patients(), provider: 'demo' });
    render(<App />);
    await addFiles(1);
    fireEvent.click(screen.getByRole('button', { name: /read documents/i }));
    expect(await screen.findByText(/rate limit/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /retry reading/i }));
    expect(await screen.findByRole('heading', { name: 'Walter Brunnhuber' })).toBeTruthy();
    expect(extract).toHaveBeenCalledTimes(2);
  });

  it('opens the live scanner from the New scan button and returns to the home screen when no camera is available', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^new scan$/i }));
    expect(await screen.findByText(/no camera available|needs https/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /use the file picker/i }));
    expect(screen.getByRole('button', { name: /^new scan$/i })).toBeTruthy();
  });
});

/** Brunnhuber on pages 1 and 2, Sedlmair only on page 3. */
function mixedPatients() {
  const [b, s] = patients();
  const repage = (p, pageFor) => {
    let i = 0;
    for (const key of ['diagnoses', 'medications', 'allergies', 'followups', 'freetext']) {
      p[key].forEach((item) => { item.source.page = pageFor(i += 1); });
    }
    p.documents = [{ type: 'letter', date: null, page: pageFor(1) }];
  };
  repage(b, (i) => (i % 2) + 1);
  repage(s, () => 3);
  return [b, s];
}

async function readThreePages() {
  extract.mockReset();
  extract.mockResolvedValue({ patients: mixedPatients(), provider: 'azure' });
  render(<App />);
  await addFiles(3);
  fireEvent.click(screen.getByRole('button', { name: /read documents/i }));
  await screen.findByRole('heading', { name: 'Walter Brunnhuber' });
}

describe('scan that mixes patients', () => {
  it('warns, names both patients and marks the page of the other patient red', async () => {
    await readThreePages();
    const banner = screen.getByRole('region', { name: /more than one patient/i });
    expect(within(banner).getAllByText(/walter brunnhuber/i).length).toBeGreaterThan(0);
    expect(within(banner).getByText(/anton sedlmair/i)).toBeTruthy();
    expect(screen.getByAltText(/^Page 3, may belong to another patient$/i)).toBeTruthy();
    expect(screen.getByAltText(/^Page 1$/i)).toBeTruthy();
    expect(within(banner).getByRole('button', { name: /^only walter brunnhuber$/i })).toBeTruthy();
    expect(within(banner).getByRole('button', { name: /^include everyone$/i })).toBeTruthy();
    expect(within(banner).getByRole('button', { name: /scan other pages/i })).toBeTruthy();
  });

  it('does not let the doctor send until a choice is made', async () => {
    window.history.replaceState(null, '', `/phone.html?s=abcdefghijklmnopqrstuvwx#k=${'A'.repeat(43)}`);
    await readThreePages();
    const send = screen.getByRole('button', { name: /confirm and send to pc/i });
    expect(send.disabled).toBe(true);
    expect(screen.getByText(/choose which patients to include first/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /include everyone/i }));
    expect(screen.getByRole('button', { name: /confirm and send to pc/i }).disabled).toBe(false);
  });

  it('"Only <main patient>" hides the other patient and can be undone with Include everyone', async () => {
    await readThreePages();
    fireEvent.click(screen.getByRole('button', { name: /^only walter brunnhuber$/i }));
    expect(screen.queryByRole('region', { name: 'Anton Sedlmair' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Walter Brunnhuber' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^include everyone$/i }));
    expect(screen.getByRole('region', { name: 'Anton Sedlmair' })).toBeTruthy();
  });

  it('sends only the main patient after choosing "Only <main patient>"', async () => {
    const key = await generateKey();
    window.history.replaceState(null, '', `/phone.html?s=abcdefghijklmnopqrstuvwx#k=${key}`);
    const sent = [];
    class FakeWebSocket {
      constructor() { setTimeout(() => this.onopen?.(), 0); }
      send(data) { sent.push(data); }
      close() { setTimeout(() => this.onclose?.({ code: 1000 }), 0); }
    }
    vi.stubGlobal('WebSocket', FakeWebSocket);
    await readThreePages();
    fireEvent.click(screen.getByRole('button', { name: /^only walter brunnhuber$/i }));
    fireEvent.click(screen.getByRole('button', { name: /confirm and send to pc/i }));
    await screen.findByText(/sent\. the photos/i);
    const payload = await decryptJson(key, sent[0]);
    expect(payload.patients.map((p) => p.name)).toEqual(['Walter Brunnhuber']);
    vi.unstubAllGlobals();
  });

  it('Scan other pages returns to the thumbnails, where the red page can be excluded; reading again drops that patient and the warning', async () => {
    await readThreePages();
    fireEvent.click(screen.getByRole('button', { name: /scan other pages/i }));
    expect(screen.getByAltText(/^Page 3, may belong to another patient$/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /exclude page 3/i }));
    expect(screen.getByRole('button', { name: /include page 3 again/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /read documents/i }));
    await screen.findByRole('heading', { name: 'Walter Brunnhuber' });
    expect(screen.queryByRole('heading', { name: 'Anton Sedlmair' })).toBeNull();
    expect(screen.queryByRole('region', { name: /more than one patient/i })).toBeNull();
  });

  it('only counts pages that exist, and still asks when the other patient cannot be tied to a scanned page', async () => {
    extract.mockReset();
    extract.mockResolvedValue({ patients: mixedPatients(), provider: 'azure' }); // Sedlmair is on page 3, but only 1 photo exists
    render(<App />);
    await addFiles(1);
    fireEvent.click(screen.getByRole('button', { name: /read documents/i }));
    await screen.findByRole('heading', { name: 'Walter Brunnhuber' });
    const banner = screen.getByRole('region', { name: /more than one patient/i });
    expect(within(banner).getByText(/more than one patient was found/i)).toBeTruthy();
    expect(within(banner).queryByText(/marked red below/i)).toBeNull();
    expect(within(banner).getByRole('button', { name: /^include everyone$/i })).toBeTruthy();
  });

  it('shows no warning for a single patient', async () => {
    extract.mockReset();
    extract.mockResolvedValue({ patients: [mixedPatients()[0]], provider: 'azure' });
    render(<App />);
    await addFiles(2);
    fireEvent.click(screen.getByRole('button', { name: /read documents/i }));
    await screen.findByRole('heading', { name: 'Walter Brunnhuber' });
    expect(screen.queryByRole('region', { name: /more than one patient/i })).toBeNull();
    expect(screen.queryByAltText(/may belong to another patient/i)).toBeNull();
  });

  it('marks a page that produced nothing in amber', async () => {
    extract.mockReset();
    extract.mockResolvedValue({ patients: [mixedPatients()[0]], provider: 'azure' });
    render(<App />);
    await addFiles(4);
    fireEvent.click(screen.getByRole('button', { name: /read documents/i }));
    await screen.findByRole('heading', { name: 'Walter Brunnhuber' });
    expect(screen.getByAltText(/^Page 4, nothing could be read$/i)).toBeTruthy();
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
    expect(await screen.findByRole('heading', { name: 'Walter Brunnhuber' })).toBeTruthy();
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
    expect(screen.queryByRole('heading', { name: 'Walter Brunnhuber' })).toBeNull();
  });

  it('shows the scanner error on the capture screen', async () => {
    globalThis.webkit = { messageHandlers: { documentScanner: { postMessage: async () => { throw 'Scanning is not supported on this device'; } } } };
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /scan with iphone scanner/i }));
    expect(await screen.findByText(/not supported on this device/i)).toBeTruthy();
  });
});

describe('header', () => {
  it('does not show which provider reads the documents, but still warns about demo data', async () => {
    const { fetchHealth } = await import('../lib/api.js');
    render(<App />);
    await waitFor(() => expect(fetchHealth).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByText(/reading documents with/i)).toBeNull();
    expect(screen.queryByText(/^demo$/i)).toBeNull();
    await addFiles(1);
    fireEvent.click(screen.getByRole('button', { name: /read documents/i }));
    await screen.findByRole('heading', { name: 'Walter Brunnhuber' });
    expect(screen.getByRole('alert').textContent).toMatch(/demo mode.*sample data/i);
  });
});

describe('phone App without a pairing', () => {
  it('shows both patients as separate cards, a Pair with a PC button instead of a send button, and copy works', async () => {
    render(<App />);
    await readDocuments();
    expect(screen.getByRole('heading', { name: 'Anton Sedlmair' })).toBeTruthy();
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

describe('navigation, home and the PC tab', () => {
  const KEY = 'A'.repeat(43);
  const SESSION = 'abcdefghijklmnopqrstuvwx';
  const link = (host = window.location.host) => `http://${host}/phone.html?s=${SESSION}#k=${KEY}`;
  const nav = () => within(screen.getByRole('navigation', { name: /main/i }));
  const pasteAndPair = (value) => {
    fireEvent.change(screen.getByRole('textbox', { name: /pairing link/i }), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: /^pair$/i }));
  };

  it('starts on a home screen with New scan, and a Scan tab and a PC tab', () => {
    render(<App />);
    expect(screen.getByRole('button', { name: /^new scan$/i })).toBeTruthy();
    expect(screen.getByText(/choose photos/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /read documents/i })).toBeNull();
    expect(nav().getByRole('button', { name: /^scan$/i }).getAttribute('aria-current')).toBe('page');
    expect(nav().getByRole('button', { name: /^pc/i }).getAttribute('aria-current')).toBeNull();
  });

  it('Choose photos opens the photo picker (no forced camera) on the home screen and after adding pages', async () => {
    render(<App />);
    const input = () => document.querySelector('input[type="file"]');
    expect(input().hasAttribute('capture')).toBe(false);
    expect(input().getAttribute('accept')).toBe('image/*');
    expect(input().multiple).toBe(true);
    await addFiles(1);
    expect(input().hasAttribute('capture')).toBe(false);
    expect(screen.getByText(/add photos/i)).toBeTruthy();
  });

  it('the PC tab shows the pairing screen, and the tabs switch back and forth', () => {
    render(<App />);
    fireEvent.click(nav().getByRole('button', { name: /^pc/i }));
    expect(screen.getByRole('heading', { name: /not paired with a pc/i })).toBeTruthy();
    expect(nav().getByRole('button', { name: /^pc/i }).getAttribute('aria-current')).toBe('page');
    expect(screen.queryByRole('button', { name: /^new scan$/i })).toBeNull();
    fireEvent.click(nav().getByRole('button', { name: /^scan$/i }));
    expect(screen.getByRole('button', { name: /^new scan$/i })).toBeTruthy();
  });

  it('pairing works on its own, before any scan: a pasted link pairs, and a later scan can be sent without any dialog', async () => {
    render(<App />);
    fireEvent.click(nav().getByRole('button', { name: /^pc/i }));
    pasteAndPair(link());
    expect(await screen.findByRole('heading', { name: /^paired with a pc$/i })).toBeTruthy();
    expect(nav().getByRole('button', { name: /^pc, paired$/i })).toBeTruthy();
    fireEvent.click(nav().getByRole('button', { name: /^scan$/i }));
    await readDocuments();
    fireEvent.click(screen.getByRole('button', { name: /include everyone/i }));
    expect(screen.getByRole('button', { name: /confirm and send to pc/i }).disabled).toBe(false);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('scanned results survive switching to the PC tab and back', async () => {
    render(<App />);
    await readDocuments();
    fireEvent.click(nav().getByRole('button', { name: /^pc/i }));
    expect(screen.queryByRole('heading', { name: 'Walter Brunnhuber' })).toBeNull();
    fireEvent.click(nav().getByRole('button', { name: /^scan$/i }));
    expect(screen.getByRole('heading', { name: 'Walter Brunnhuber' })).toBeTruthy();
  });

  it('Pair with a PC on the review screen opens the PC tab, and after pairing returns to the review with the results intact', async () => {
    render(<App />);
    await readDocuments();
    fireEvent.click(screen.getByRole('button', { name: /pair with a pc/i }));
    expect(screen.getByRole('heading', { name: /not paired with a pc/i })).toBeTruthy();
    pasteAndPair(link());
    expect(await screen.findByRole('heading', { name: 'Walter Brunnhuber' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /confirm and send to pc/i })).toBeTruthy();
    expect(nav().getByRole('button', { name: /^scan$/i }).getAttribute('aria-current')).toBe('page');
  });

  it('refuses a link from another server and keeps the PC tab with the reason', async () => {
    render(<App />);
    fireEvent.click(nav().getByRole('button', { name: /^pc/i }));
    pasteAndPair(link('evil.example.com'));
    expect(await screen.findByText(/another server/i)).toBeTruthy();
    expect(screen.getByRole('heading', { name: /not paired with a pc/i })).toBeTruthy();
  });

  it('refuses text that is not a pairing link', async () => {
    render(<App />);
    fireEvent.click(nav().getByRole('button', { name: /^pc/i }));
    pasteAndPair('hello');
    expect(await screen.findByText(/pairing link/i)).toBeTruthy();
  });

  it('Disconnect forgets the pairing', async () => {
    render(<App />);
    fireEvent.click(nav().getByRole('button', { name: /^pc/i }));
    pasteAndPair(link());
    await screen.findByRole('heading', { name: /^paired with a pc$/i });
    fireEvent.click(screen.getByRole('button', { name: /disconnect/i }));
    expect(screen.getByRole('heading', { name: /not paired with a pc/i })).toBeTruthy();
    expect(nav().getByRole('button', { name: /^pc, not paired$/i })).toBeTruthy();
  });

  it('the app works without ever pairing: copy still works', async () => {
    render(<App />);
    await readDocuments();
    fireEvent.click(screen.getAllByRole('button', { name: /^copy$/i })[0]);
    expect(copyText).toHaveBeenCalled();
  });
});

describe('starting a new scan', () => {
  it('New scan on the review screen asks first; Cancel keeps the results, confirming clears them and shows the home screen', async () => {
    render(<App />);
    await readDocuments();
    fireEvent.click(screen.getByRole('button', { name: /^new scan$/i }));
    const dialog = await screen.findByRole('dialog', { name: /start a new scan/i });
    fireEvent.click(within(dialog).getByRole('button', { name: /^cancel$/i }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Walter Brunnhuber' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^new scan$/i }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: /start a new scan/i })).getByRole('button', { name: /start new scan/i }));
    expect(screen.queryByRole('heading', { name: 'Walter Brunnhuber' })).toBeNull();
    expect(screen.getByRole('button', { name: /^new scan$/i })).toBeTruthy();
    expect(screen.queryByAltText(/^Page 1/)).toBeNull();
  });

  it('the pages choose-photos adds show as a single scrolling row with a Read documents button', async () => {
    render(<App />);
    await addFiles(3);
    const row = screen.getByRole('list', { name: /scanned pages/i });
    expect(row.className).toMatch(/strip/);
    expect(within(row).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByRole('button', { name: /read documents/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /scan more pages/i })).toBeTruthy();
  });

  it('after sending, a New scan button starts over', async () => {
    const key = await generateKey();
    window.history.replaceState(null, '', `/phone.html?s=abcdefghijklmnopqrstuvwx#k=${key}`);
    class FakeWebSocket {
      constructor() { setTimeout(() => this.onopen?.(), 0); }
      send() {}
      close() { setTimeout(() => this.onclose?.({ code: 1000 }), 0); }
    }
    vi.stubGlobal('WebSocket', FakeWebSocket);
    render(<App />);
    await readDocuments();
    fireEvent.click(screen.getByRole('button', { name: /include everyone/i }));
    fireEvent.click(screen.getByRole('button', { name: /confirm and send to pc/i }));
    await screen.findByText(/sent\. the photos/i);
    fireEvent.click(screen.getByRole('button', { name: /^new scan$/i }));
    expect(screen.queryByText(/sent\. the photos/i)).toBeNull();
    expect(screen.getByText(/choose photos/i)).toBeTruthy();
    vi.unstubAllGlobals();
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
    fireEvent.click(screen.getByRole('button', { name: /include everyone/i }));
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
