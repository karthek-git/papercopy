import { t } from '@shared/i18n.js';
import Icon from '../ui/Icon.jsx';

/** The Scan tab when nothing has been scanned yet. Pairing a PC is optional and lives in the PC tab. */
export default function HomeScreen({ onNewScan, onAdd, onNativeScan, error }) {
  return (
    <>
      <section className="card empty-state">
        <span className="icon-badge" aria-hidden="true"><Icon name="doc" size={36} /></span>
        <h2>{t('home.title')}</h2>
        <p className="supporting">
          {t('home.text')}
        </p>
        <div style={{ display: 'grid', gap: 12, width: '100%', marginTop: 16 }}>
          {onNativeScan && (
            <button type="button" className="btn btn--filled btn--block btn--icon-lead" onClick={onNativeScan}>
              <Icon name="camera" size={18} />{t('home.nativeScan')}
            </button>
          )}
          <button
            type="button"
            className={`btn btn--block btn--icon-lead ${onNativeScan ? 'btn--tonal' : 'btn--filled'}`}
            onClick={onNewScan}
          >
            <Icon name="camera" size={18} />{t('home.newScan')}
          </button>
          <label className="btn btn--outlined btn--block btn--icon-lead">
            <Icon name="image" size={18} />{t('home.choosePhotos')}
            <input
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={(e) => { onAdd([...e.target.files]); e.target.value = ''; }}
            />
          </label>
        </div>
      </section>
      {error && (
        <div className="banner banner--error" role="alert">
          <Icon name="error" />
          <p>{error}</p>
        </div>
      )}
    </>
  );
}
