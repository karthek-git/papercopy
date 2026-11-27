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

const picker = () => screen.getByRole('combobox', { name: /language|sprache/i });

describe('language', () => {
  it('follows a German system language by default', () => {
    systemLanguages(['de-DE', 'en-US']);
    render(<App />);
    expect(screen.getByRole('button', { name: /^neuer scan$/i })).toBeTruthy();
    expect(screen.getByText(/fotos auswählen/i)).toBeTruthy();
    expect(within(screen.getByRole('navigation', { name: /hauptnavigation/i })).getByRole('button', { name: /^scannen$/i })).toBeTruthy();
    expect(document.documentElement.lang).toBe('de');
    expect(picker().value).toBe('system');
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
    fireEvent.change(picker(), { target: { value: 'de' } });
    expect(screen.getByRole('button', { name: /^neuer scan$/i })).toBeTruthy();
    expect(picker().value).toBe('de');
    unmount();
    render(<App />);
    expect(screen.getByRole('button', { name: /^neuer scan$/i })).toBeTruthy();
    fireEvent.change(picker(), { target: { value: 'en' } });
    expect(screen.getByRole('button', { name: /^new scan$/i })).toBeTruthy();
  });

  it('choosing System default follows the system again', () => {
    systemLanguages(['de-DE']);
    render(<App />);
    fireEvent.change(picker(), { target: { value: 'en' } });
    expect(screen.getByRole('button', { name: /^new scan$/i })).toBeTruthy();
    fireEvent.change(picker(), { target: { value: 'system' } });
    expect(screen.getByRole('button', { name: /^neuer scan$/i })).toBeTruthy();
  });

  it('the PC tab is in German too', () => {
    systemLanguages(['de-DE']);
    render(<App />);
    fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name: /^pc/i }));
    expect(screen.getByRole('heading', { name: /nicht mit einem pc verbunden/i })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: /verbindungslink/i })).toBeTruthy();
  });
});
