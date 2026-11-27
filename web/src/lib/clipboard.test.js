import { copyText } from './clipboard.js';

afterEach(() => {
  vi.restoreAllMocks();
  delete navigator.clipboard;
  delete document.execCommand;
});

describe('copyText', () => {
  it('uses the async clipboard API when available', async () => {
    const writeText = vi.fn().mockResolvedValue();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    expect(await copyText('Metformin (stopped)')).toBe(true);
    expect(writeText).toHaveBeenCalledWith('Metformin (stopped)');
  });

  it('falls back to execCommand when the clipboard API rejects', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) }, configurable: true });
    document.execCommand = vi.fn().mockReturnValue(true);
    expect(await copyText('x')).toBe(true);
    expect(document.execCommand).toHaveBeenCalledWith('copy');
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('resolves false when every route fails', async () => {
    document.execCommand = vi.fn().mockReturnValue(false);
    expect(await copyText('x')).toBe(false);
  });

  it('resolves false when execCommand is missing', async () => {
    expect(await copyText('x')).toBe(false);
  });
});
