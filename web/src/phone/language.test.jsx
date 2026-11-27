import { render, screen, fireEvent, within } from '@testing-library/react';
import App from './App.jsx';
import { setLanguage } from '@shared/i18n.js';

vi.mock('../lib/api.js', () => ({
  fetchHealth: vi.fn().mockResolvedValue({ ok: true, provider: 'demo' }),
  extract: vi.fn(),
}));
vi.mock('../lib/resizeImage.js', () => ({
  resizeImage: vi.fn().mockResolvedValue({ mediaType: 'image/jpeg', data: 'QUJD', previewUrl: 'blob:x' }),
}));
vi.mock('../lib/clipboard.js', () => ({ copyText: vi.fn().mockResolvedValue(true) }));

const systemLanguages = (list) => vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(list);

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  setLanguage('en');
  document.documentElement.lang = 'en';
});

const toggle = () => screen.getByRole('button', { name: /language|sprache/i });
const shown = () => toggle().textContent;

describe('language', () => {
  it('follows a German system language by default', () => {
    systemLanguages(['de-DE', 'en-US']);
    render(<App />);
    expect(screen.getByRole('button', { name: /^neuer scan$/i })).toBeTruthy();
    expect(screen.getByText(/fotos auswählen/i)).toBeTruthy();
    expect(within(screen.getByRole('navigation', { name: /hauptnavigation/i })).getByRole('button', { name: /^scannen$/i })).toBeTruthy();
    expect(document.documentElement.lang).toBe('de');
    expect(shown()).toBe('DE');
  });

  it('is English for any other system language', () => {
    systemLanguages(['fr-FR']);
    render(<App />);
    expect(screen.getByRole('button', { name: /^new scan$/i })).toBeTruthy();
    expect(document.documentElement.lang).toBe('en');
  });

  it('the picker switches the language immediately and remembers the choice', () => {
    systemLanguages(['en-US']);
    const { unmount } = render(<App />);
    expect(shown()).toBe('EN');
    fireEvent.click(toggle());
    expect(screen.getByRole('button', { name: /^neuer scan$/i })).toBeTruthy();
    expect(shown()).toBe('DE');
    unmount();
    render(<App />);
    expect(screen.getByRole('button', { name: /^neuer scan$/i })).toBeTruthy();
    fireEvent.click(toggle());
    expect(screen.getByRole('button', { name: /^new scan$/i })).toBeTruthy();
    expect(shown()).toBe('EN');
  });

  it('is a single small text that shows the language in use, not a list of languages', () => {
    systemLanguages(['de-DE']);
    render(<App />);
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getAllByRole('button', { name: /sprache|language/i })).toHaveLength(1);
    expect(shown()).toBe('DE');
    fireEvent.click(toggle());
    expect(shown()).toBe('EN');
    fireEvent.click(toggle());
    expect(shown()).toBe('DE');
  });

  it('the app title is hidden while the live camera is open, to give the camera the room', async () => {
    systemLanguages(['en-US']);
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'NotFoundError' })) } });
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Paper-to-PC', level: 1 })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^new scan$/i }));
    expect(screen.queryByRole('heading', { name: 'Paper-to-PC', level: 1 })).toBeNull();
    delete navigator.mediaDevices;
  });

  it('the PC tab is in German too', () => {
    systemLanguages(['de-DE']);
    render(<App />);
    fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name: /^pc/i }));
    expect(screen.getByRole('heading', { name: /nicht mit einem pc verbunden/i })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: /verbindungslink/i })).toBeTruthy();
  });
});
