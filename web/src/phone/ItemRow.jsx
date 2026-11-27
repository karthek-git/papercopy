import { useEffect, useRef, useState } from 'react';
import { formatItemText } from '@shared/review.js';
import { docName, statusLabel, t } from '@shared/i18n.js';
import { copyText } from '../lib/clipboard.js';
import { chipVariant } from '../ui/chipVariant.js';
import Icon from '../ui/Icon.jsx';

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
  return chips;
}

/** The reason a superseded entry is outdated, in the current language (older annotations keep their stored text). */
function reasonText(reconcile) {
  if (!reconcile.reason) return '';
  if (!reconcile.reasonCode) return reconcile.reason;
  const params = { ...reconcile.reasonParams };
  if (params.doc) params.doc = docName(params.doc);
  return t(`reason.${reconcile.reasonCode}`, params);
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
        <span className="item__check">
          <input type="checkbox" checked={checked} onChange={() => onToggle(item.id)} />
        </span>
        <span className="item__text">{item.text}</span>
      </label>
      <div className="item__meta">
        {chipsFor(kind, item).map((chip) => (
          <span key={chip} className={`chip chip--${chipVariant(chip)}`}>{statusLabel(chip)}</span>
        ))}
        {item.reconcile?.role === 'superseded' && (
          <span className="chip chip--warning">
            {item.reconcile.sameDocument ? t('chip.repeated') : t('chip.outdated')} · {docName(item.reconcile.docLabel)}{reasonText(item.reconcile) ? ` (${reasonText(item.reconcile)})` : ''}
          </span>
        )}
        {item.reconcile?.contradicts?.length > 0 && (
          <span className="chip chip--warning"><Icon name="warning" size={14} />{t('chip.contradicts', { list: item.reconcile.contradicts.join(', ') })}</span>
        )}
        {item.reconcile?.role === 'current' && item.reconcile.alsoIn > 0 && (
          <span className="chip">{t('chip.alsoIn', { count: item.reconcile.alsoIn })}</span>
        )}
        {item.source?.handwritten && <span className="chip"><Icon name="edit" size={14} />{t('chip.handwritten')}</span>}
        {item.confidence < LOW && <span className="chip chip--warning"><Icon name="warning" size={14} />{t('chip.lowConfidence')}</span>}
      </div>
      <div className="item__actions">
        <button type="button" className="btn btn--text btn--small btn--icon-lead" onClick={copy}>
          <Icon name={copyState === 'copied' ? 'check' : 'copy'} size={18} />
          <span>{copyState === 'copied' ? t('common.copied') : t('common.copy')}</span>
        </button>
        <button type="button" className="btn btn--text btn--small btn--icon-lead" onClick={() => onShowScan(item)}>
          <Icon name="eye" size={18} />
          <span>{t('item.showOnScan')}</span>
        </button>
      </div>
      {copyState === 'failed' && <p className="error-text" role="status">{t('common.copyFailed')}</p>}
    </li>
  );
}
