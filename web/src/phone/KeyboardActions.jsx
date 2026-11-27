import { useState } from 'react';
import { isNative, sendToKeyboard, clearKeyboard } from '@shared/bridge.js';
import { toKeyboardItems } from '@shared/review.js';
import { t } from '@shared/i18n.js';
import Icon from '../ui/Icon.jsx';

/** Only renders inside the native shell, where the custom keyboard exists. */
export default function KeyboardActions({ patient, selectedIds }) {
  const [state, setState] = useState('idle'); // idle | sent | cleared | failed
  if (!isNative()) return null;

  const send = () => setState(sendToKeyboard(toKeyboardItems(patient, selectedIds)) ? 'sent' : 'failed');
  const clear = () => setState(clearKeyboard() ? 'cleared' : 'failed');

  return (
    <div className="keyboard">
      <h3 className="section-title">{t('keyboard.title')}</h3>
      <div className="item__actions" style={{ marginTop: 0 }}>
        <button type="button" className="btn btn--tonal btn--small btn--icon-lead" onClick={send}>
          <Icon name="keyboard" size={18} />{t('keyboard.send')}
        </button>
        <button type="button" className="btn btn--text btn--small" onClick={clear}>{t('keyboard.clear')}</button>
      </div>
      <p className="muted">{t('keyboard.hint')}</p>
      {state === 'sent' && <p role="status" className="muted">{t('keyboard.sent')}</p>}
      {state === 'cleared' && <p role="status" className="muted">{t('keyboard.cleared')}</p>}
      {state === 'failed' && <p className="error-text" role="status">{t('keyboard.failed')}</p>}
    </div>
  );
}
