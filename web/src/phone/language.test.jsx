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

const group = () => screen.getByRole('group', { name: /language|sprache/i });
const pick = (code) => fireEvent.click(within(group()).getByRole('button', { name: code }));
const pressed = (code) => within(group()).getByRole('button', { name: code }).getAttribute('aria-pressed');

describe('language', () => {
  it('follows a German system language by default', () => {
    systemLanguages(['de-DE', 'en-US']);
    render(<App />);
    expect(screen.getByRole('button', { name: /^neuer scan$/i })).toBeTruthy();
    expect(screen.getByText(/fotos auswählen/i)).toBeTruthy();
    expect(within(screen.getByRole('navigation', { name: /hauptnavigation/i })).getByRole('button', { name: /^scannen$/i })).toBeTruthy();
    expect(document.documentElement.lang).toBe('de');
    expect(pressed('DE')).toBe('true');
    expect(pressed('EN')).toBe('false');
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
    expect(pressed('EN')).toBe('true');
    pick('DE');
    expect(screen.getByRole('button', { name: /^neuer scan$/i })).toBeTruthy();
    expect(pressed('DE')).toBe('true');
    unmount();
    render(<App />);
    expect(screen.getByRole('button', { name: /^neuer scan$/i })).toBeTruthy();
    pick('EN');
    expect(screen.getByRole('button', { name: /^new scan$/i })).toBeTruthy();
  });

  it('an explicit choice beats the system language, and the buttons are small text', () => {
    systemLanguages(['de-DE']);
    render(<App />);
    pick('EN');
    expect(screen.getByRole('button', { name: /^new scan$/i })).toBeTruthy();
    expect(pressed('EN')).toBe('true');
    expect(within(group()).getByRole('button', { name: 'EN' }).textContent).toBe('EN');
    expect(within(group()).getByRole('button', { name: 'DE' }).textContent).toBe('DE');
  });

  it('the PC tab is in German too', () => {
    systemLanguages(['de-DE']);
    render(<App />);
    fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name: /^pc/i }));
    expect(screen.getByRole('heading', { name: /nicht mit einem pc verbunden/i })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: /verbindungslink/i })).toBeTruthy();
  });
});
