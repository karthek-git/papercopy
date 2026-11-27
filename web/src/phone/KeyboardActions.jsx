import { useState } from 'react';
import { isNative, sendToKeyboard, clearKeyboard } from '@shared/bridge.js';
import { toKeyboardItems } from '@shared/review.js';

/** Only renders inside the native shell, where the custom keyboard exists. */
export default function KeyboardActions({ patient, selectedIds }) {
  const [state, setState] = useState('idle'); // idle | sent | cleared | failed
  if (!isNative()) return null;

  const send = () => setState(sendToKeyboard(toKeyboardItems(patient, selectedIds)) ? 'sent' : 'failed');
  const clear = () => setState(clearKeyboard() ? 'cleared' : 'failed');

  return (
    <div className="keyboard">
      <h3>Keyboard</h3>
      <div className="item__actions">
        <button type="button" onClick={send}>Send selected to keyboard</button>
        <button type="button" className="link" onClick={clear}>Clear keyboard</button>
      </div>
      <p className="muted">Switch to the Paper-to-PC keyboard in any app and tap an item.</p>
      {state === 'sent' && <p role="status">Items are on the keyboard for 15 minutes.</p>}
      {state === 'cleared' && <p role="status">Keyboard cleared.</p>}
      {state === 'failed' && <p className="error" role="status">Could not reach the keyboard.</p>}
    </div>
  );
}
