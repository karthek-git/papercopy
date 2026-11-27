import { render, screen, fireEvent, act, within } from '@testing-library/react';
import LiveScan from './LiveScan.jsx';

const W = 32;
const H = 32;
const stripes = () => Uint8Array.from({ length: W * H }, (_, i) => (((Math.floor(i / W) >> 1) & 1) ? 210 : 40));

function fakeCamera() {
  let n = 0;
  return {
    video: document.createElement('div'),
    grabFrame: vi.fn(() => ({ grey: stripes(), width: W, height: H })),
    capturePage: vi.fn(async () => ({ mediaType: 'image/jpeg', data: `D${(n += 1)}`, previewUrl: `blob:${n}` })),
    stop: vi.fn(),
  };
}

function setup(props = {}) {
  const camera = fakeCamera();
  const onPage = vi.fn();
  const onDone = vi.fn();
  const onCancel = vi.fn();
  const utils = render(
    <LiveScan
      createCamera={async () => camera}
      pages={[]}
      sentCount={0}
      onPage={onPage}
      onRemove={vi.fn()}
      onDone={onDone}
      onCancel={onCancel}
      {...props}
    />,
  );
  return { camera, onPage, onDone, onCancel, ...utils };
}

const advance = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('LiveScan', () => {
  it('captures a steady page automatically, once, and says photos are sent as you scan', async () => {
    const { onPage } = setup();
    await advance(100);
    fireEvent.click(screen.getByRole('button', { name: /scanning tips/i }));
    expect(screen.getByText(/photos are sent for reading as you scan/i)).toBeTruthy();
    await advance(2000);
    expect(onPage).toHaveBeenCalledTimes(1);
    expect(onPage.mock.calls[0][0]).toMatchObject({ mediaType: 'image/jpeg', data: 'D1' });
    await advance(4000);
    expect(onPage).toHaveBeenCalledTimes(1);
  });

  it('asks "Finished scanning?" 10 s after the last page, and again after Keep scanning', async () => {
    setup();
    await advance(2000);
    expect(screen.queryByRole('dialog')).toBeNull();
    await advance(10500);
    expect(screen.getByRole('dialog', { name: /finished scanning/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /keep scanning/i }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await advance(10500);
    expect(screen.getByRole('dialog', { name: /finished scanning/i })).toBeTruthy();
  });

  it('Done in the dialog finishes the scan', async () => {
    const { onDone } = setup();
    await advance(13000);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^done$/i }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('the Done button works at any time, and the Capture button adds a page', async () => {
    const { onPage, onDone } = setup();
    await advance(200);
    fireEvent.click(screen.getByRole('button', { name: /^capture$/i }));
    await advance(10);
    expect(onPage).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('Done waits for a capture that is still in progress so the last page is not lost', async () => {
    const order = [];
    const camera = fakeCamera();
    camera.capturePage = vi.fn(() => new Promise((resolve) => setTimeout(() => resolve({ mediaType: 'image/jpeg', data: 'SLOW', previewUrl: 'blob:slow' }), 300)));
    const onPage = vi.fn(() => order.push('page'));
    const onDone = vi.fn(() => order.push('done'));
    render(<LiveScan createCamera={async () => camera} pages={[]} sentCount={0} onPage={onPage} onRemove={vi.fn()} onDone={onDone} onCancel={vi.fn()} />);
    await advance(100);
    fireEvent.click(screen.getByRole('button', { name: /^capture$/i }));
    await advance(20);
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    await advance(20);
    expect(onDone).not.toHaveBeenCalled();
    await advance(500);
    expect(order).toEqual(['page', 'done']);
  });

  it('shows the page counter, marks sent pages and only lets unsent pages be removed', async () => {
    const onRemove = vi.fn();
    const pages = [1, 2, 3].map((n) => ({ mediaType: 'image/jpeg', data: `D${n}`, previewUrl: `blob:${n}` }));
    setup({ pages, sentCount: 2, onRemove });
    await advance(100);
    expect(screen.getByText(/3 pages, 2 sent for reading/i)).toBeTruthy();
    expect(screen.getAllByLabelText(/sent for reading/i)).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /remove page 1/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /remove page 3/i }));
    expect(onRemove).toHaveBeenCalledWith(2);
  });

  it('shows the pages as a single scrolling row and scrolls to the newest page when one is added', async () => {
    const scrollTo = vi.fn();
    const original = HTMLElement.prototype.scrollTo;
    HTMLElement.prototype.scrollTo = scrollTo;
    const page = (n) => ({ mediaType: 'image/jpeg', data: `D${n}`, previewUrl: `blob:${n}` });
    const props = { createCamera: async () => fakeCamera(), sentCount: 0, onPage: vi.fn(), onRemove: vi.fn(), onDone: vi.fn(), onCancel: vi.fn() };
    const { rerender } = render(<LiveScan {...props} pages={[page(1)]} />);
    await advance(50);
    expect(screen.getByRole('list', { name: /scanned pages/i }).className).toMatch(/strip/);
    scrollTo.mockClear();
    rerender(<LiveScan {...props} pages={[page(1), page(2)]} />);
    await advance(50);
    expect(scrollTo).toHaveBeenCalled();
    HTMLElement.prototype.scrollTo = original;
  });

  it('cancels from the close button in the top row', async () => {
    const { onCancel } = setup();
    await advance(50);
    fireEvent.click(screen.getByRole('button', { name: /cancel scanning/i }));
    expect(onCancel).toHaveBeenCalled();
  });

  it('keeps the tip hidden behind an info button so the camera view stays big, and toggles it', async () => {
    setup();
    await advance(100);
    const info = screen.getByRole('button', { name: /scanning tips/i });
    expect(info.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText(/hold each page still/i)).toBeNull();
    fireEvent.click(info);
    expect(info.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText(/hold each page still/i)).toBeTruthy();
    fireEvent.click(info);
    expect(screen.queryByText(/hold each page still/i)).toBeNull();
  });

  it('stops the camera when it unmounts', async () => {
    const { camera, unmount } = setup();
    await advance(100);
    unmount();
    expect(camera.stop).toHaveBeenCalled();
  });

  it('shows the camera error and a way back to the file picker', async () => {
    const onCancel = vi.fn();
    render(<LiveScan createCamera={async () => { throw new Error('Camera permission denied'); }} pages={[]} sentCount={0} onPage={vi.fn()} onRemove={vi.fn()} onDone={vi.fn()} onCancel={onCancel} />);
    await advance(10);
    expect(screen.getByText(/camera permission denied/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /use the file picker/i }));
    expect(onCancel).toHaveBeenCalled();
  });
});
