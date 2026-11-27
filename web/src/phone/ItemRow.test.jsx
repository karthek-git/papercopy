import { render, screen, fireEvent } from '@testing-library/react';
import ItemRow from './ItemRow.jsx';

vi.mock('../lib/clipboard.js', () => ({ copyText: vi.fn() }));
import { copyText } from '../lib/clipboard.js';

const src = { page: 1, bbox: null, handwritten: false };
const metformin = { id: 'm6', text: 'Metformin', substance: 'Metformin', strength: null, scheduleRaw: null, status: 'stopped', change: null, note: null, source: src, confidence: 0.95 };

const setup = (props = {}) => render(
  <ItemRow kind="medication" item={metformin} checked onToggle={vi.fn()} onShowScan={vi.fn()} {...props} />,
);

describe('ItemRow', () => {
  beforeEach(() => copyText.mockReset());

  it('copies the item text and shows Copied', async () => {
    copyText.mockResolvedValue(true);
    setup();
    fireEvent.click(screen.getByRole('button', { name: /^copy$/i }));
    expect(copyText).toHaveBeenCalledWith('Metformin (stopped)');
    expect(await screen.findByText('Copied')).toBeTruthy();
  });

  it('tells the doctor when copying failed', async () => {
    copyText.mockResolvedValue(false);
    setup();
    fireEvent.click(screen.getByRole('button', { name: /^copy$/i }));
    expect(await screen.findByText('Copy failed, select and copy manually')).toBeTruthy();
  });

  it('calls onToggle with the item id when the tick box is clicked', () => {
    const onToggle = vi.fn();
    setup({ onToggle });
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onToggle).toHaveBeenCalledWith('m6');
  });

  it('marks low confidence items', () => {
    setup({ item: { ...metformin, confidence: 0.4 }, checked: false });
    expect(screen.getByText(/low confidence/i)).toBeTruthy();
  });

  it('labels an entry repeated in the same document as Repeated, and one from an older document as Outdated', () => {
    const base = { ...metformin, reconcile: { role: 'superseded', key: 'x', supersededBy: 'y', docLabel: '30.10.2026 Entlassungsbericht' } };
    const { unmount } = setup({ item: { ...base, reconcile: { ...base.reconcile, sameDocument: true } } });
    expect(screen.getByText('Repeated · 30.10.2026 Entlassungsbericht')).toBeTruthy();
    unmount();
    setup({ item: { ...base, reconcile: { ...base.reconcile, sameDocument: false } } });
    expect(screen.getByText('Outdated · 30.10.2026 Entlassungsbericht')).toBeTruthy();
  });

  it('shows status and handwritten chips and a show-on-scan button', () => {
    const onShowScan = vi.fn();
    setup({ item: { ...metformin, source: { ...src, handwritten: true } }, onShowScan });
    expect(screen.getByText('stopped')).toBeTruthy();
    expect(screen.getByText('handwritten')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /show on scan/i }));
    expect(onShowScan).toHaveBeenCalled();
  });
});
