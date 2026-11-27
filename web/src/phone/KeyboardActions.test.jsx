import { render, screen, fireEvent } from '@testing-library/react';
import KeyboardActions from './KeyboardActions.jsx';

const src = { page: 1, bbox: null, handwritten: false };
const patient = {
  id: 'p1', name: 'Walter Brunnhuber', dob: '1946-03-04', documents: [], diagnoses: [], allergies: [], followups: [], freetext: [],
  medications: [
    { id: 'm1', text: 'Apixaban', substance: 'Apixaban', strength: '2.5 mg', scheduleRaw: null, status: 'unchanged', change: null, note: null, source: src, confidence: 0.9 },
    { id: 'm2', text: 'Metformin', substance: 'Metformin', strength: null, scheduleRaw: null, status: 'stopped', change: null, note: null, source: src, confidence: 0.9 },
  ],
};

afterEach(() => { delete globalThis.webkit; });

describe('KeyboardActions', () => {
  it('renders nothing outside the native shell', () => {
    const { container } = render(<KeyboardActions patient={patient} selectedIds={['m1']} />);
    expect(container.innerHTML).toBe('');
  });

  it('posts only the selected items when sending to the keyboard', () => {
    const posted = [];
    globalThis.webkit = { messageHandlers: { keyboardBridge: { postMessage: (m) => posted.push(m) } } };
    render(<KeyboardActions patient={patient} selectedIds={['m2']} />);
    fireEvent.click(screen.getByRole('button', { name: /send selected to keyboard/i }));
    expect(posted).toHaveLength(1);
    expect(posted[0].type).toBe('set');
    expect(posted[0].items.map((i) => i.text)).toEqual(['Metformin (stopped)']);
    expect(screen.getByText(/switch to the paper-to-pc keyboard/i)).toBeTruthy();
  });

  it('posts a clear message when clearing the keyboard', () => {
    const posted = [];
    globalThis.webkit = { messageHandlers: { keyboardBridge: { postMessage: (m) => posted.push(m) } } };
    render(<KeyboardActions patient={patient} selectedIds={['m1']} />);
    fireEvent.click(screen.getByRole('button', { name: /clear keyboard/i }));
    expect(posted).toEqual([{ type: 'clear' }]);
  });
});
