import { t } from '@shared/i18n.js';
import Icon from '../ui/Icon.jsx';
import PageThumbs from '../ui/PageThumbs.jsx';

/** The Scan tab once there are pages: a single scrolling row of pages, ways to add more, and Read documents. */
export default function CaptureStep({ images, sentCount = 0, statuses = {}, onAdd, onRemove, onToggleExclude, onRead, onScan, onNativeScan, error }) {
  return (
    <>
      <section className="card">
        <h2>{t('capture.title')}</h2>
        <p className="supporting">{t('capture.hint')}</p>
        <PageThumbs pages={images} sentCount={sentCount} statuses={statuses} onRemove={onRemove} onToggleExclude={onToggleExclude} />
        <div className="actions-row">
          <button type="button" className="btn btn--tonal btn--small btn--icon-lead" onClick={onScan}>
            <Icon name="camera" size={18} />{t('capture.scanMore')}
          </button>
          <label className="btn btn--outlined btn--small btn--icon-lead">
            <Icon name="image" size={18} />{t('capture.addPhotos')}
            <input
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={(e) => { onAdd([...e.target.files]); e.target.value = ''; }}
            />
          </label>
          {onNativeScan && (
            <button type="button" className="btn btn--text btn--small" onClick={onNativeScan}>{t('home.nativeScan')}</button>
          )}
        </div>
      </section>

      {error && (
        <div className="banner banner--error" role="alert">
          <Icon name="error" />
          <p>{error}</p>
        </div>
      )}

      <div className="fab-bar">
        <div className="fab-bar__inner">
          <button type="button" className="btn btn--filled btn--fab" disabled={images.length === 0} onClick={onRead}>
            {error ? t('capture.retry') : t('capture.read')}
          </button>
        </div>
      </div>
    </>
  );
}
