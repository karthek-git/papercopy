import { useEffect, useRef, useState } from 'react';
import { copyText } from '../lib/clipboard.js';
import { t } from '@shared/i18n.js';
import Icon from './Icon.jsx';

/** Copies text produced by getText() when clicked; shows Copied for a moment, or why it failed. */
export default function CopyButton({ getText, children, disabled = false, variant = 'text' }) {
  const [state, setState] = useState('idle'); // idle | copied | failed
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    const ok = await copyText(getText());
    setState(ok ? 'copied' : 'failed');
    clearTimeout(timer.current);
    if (ok) timer.current = setTimeout(() => setState('idle'), 1500);
  }

  return (
    <>
      <button type="button" className={`btn btn--${variant} btn--small btn--icon-lead`} onClick={copy} disabled={disabled}>
        <Icon name={state === 'copied' ? 'check' : 'copy'} size={18} />
        <span>{state === 'copied' ? t('common.copied') : (children ?? t('common.copy'))}</span>
      </button>
      {state === 'failed' && <span className="error-text" role="status">{t('common.copyFailed')}</span>}
    </>
  );
}
