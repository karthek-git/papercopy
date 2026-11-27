import { useRef } from 'react';
import { t } from '@shared/i18n.js';
import { useModal } from './useModal.js';

/** Basic Material 3 dialog with a title, a short text, and Cancel / confirm actions. */
export default function ConfirmDialog({ title, text, confirmLabel, onConfirm, onCancel }) {
  const ref = useRef(null);
  useModal(ref);
  return (
    <dialog ref={ref} className="dialog" aria-label={title} onCancel={(e) => { e.preventDefault(); onCancel(); }}>
      <h2>{title}</h2>
      <p>{text}</p>
      <div className="dialog__actions">
        <button type="button" className="btn btn--text" onClick={onCancel}>{t('common.cancel')}</button>
        <button type="button" className="btn btn--text" onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </dialog>
  );
}
