import { useEffect, useRef, useState } from 'react';
import { formatItemText } from '@shared/review.js';
import { copyText } from '../lib/clipboard.js';

const LOW = 0.7;

function chipsFor(kind, item) {
  const chips = [];
  if (kind === 'diagnosis') {
    if (item.certainty !== 'confirmed') chips.push(item.certainty);
    if (item.status !== 'active') chips.push(item.status);
    if (item.change) chips.push(`${item.change.from} → ${item.change.to}`);
  }
  if (kind === 'medication') {
    if (item.status !== 'unchanged') chips.push(item.status);
    if (item.change) chips.push(`${item.change.from} → ${item.change.to}`);
  }
  if (item.source?.handwritten) chips.push('handwritten');
  return chips;
}

export default function ItemRow({ kind, item, checked, onToggle, onShowScan }) {
  const [copyState, setCopyState] = useState('idle'); // idle | copied | failed
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    const ok = await copyText(formatItemText(kind, item));
    setCopyState(ok ? 'copied' : 'failed');
    clearTimeout(timer.current);
    if (ok) timer.current = setTimeout(() => setCopyState('idle'), 1500);
  }

  return (
    <li className={`item${checked ? '' : ' item--off'}`}>
      <label className="item__main">
        <input type="checkbox" checked={checked} onChange={() => onToggle(item.id)} />
        <span className="item__text">{item.text}</span>
      </label>
      <div className="item__meta">
        {chipsFor(kind, item).map((chip) => <span key={chip} className="chip">{chip}</span>)}
        {item.confidence < LOW && <span className="chip chip--warn">Low confidence</span>}
      </div>
      <div className="item__actions">
        <button type="button" onClick={copy}>{copyState === 'copied' ? 'Copied' : 'Copy'}</button>
        <button type="button" className="link" onClick={() => onShowScan(item)}>Show on scan</button>
      </div>
      {copyState === 'failed' && <p className="error" role="status">Copy failed, select and copy manually</p>}
    </li>
  );
}
