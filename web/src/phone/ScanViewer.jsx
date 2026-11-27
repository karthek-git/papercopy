import { useRef } from 'react';
import { useModal } from '../ui/useModal.js';
import { t } from '@shared/i18n.js';
import Icon from '../ui/Icon.jsx';

export default function ScanViewer({ images, page, bbox, onClose }) {
  const ref = useRef(null);
  useModal(ref);
  const image = images[(page ?? 1) - 1];
  const box = Array.isArray(bbox) && bbox.length === 4 ? bbox : null;
  return (
    <dialog
      ref={ref}
      className="viewer"
      aria-label={t('viewer.label', { page })}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
    >
      <div className="viewer__bar">
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close')}><Icon name="close" /></button>
        <h2>{t('page.label', { page })}</h2>
      </div>
      {image ? (
        <div className="viewer__page">
          <img src={image.previewUrl} alt={t('page.label', { page })} />
          {box && (
            <div
              className="viewer__box"
              style={{ left: `${box[0] * 100}%`, top: `${box[1] * 100}%`, width: `${box[2] * 100}%`, height: `${box[3] * 100}%` }}
            />
          )}
        </div>
      ) : <p className="muted" style={{ margin: 16 }}>{t('viewer.gone')}</p>}
    </dialog>
  );
}
