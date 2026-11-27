import Icon from '../ui/Icon.jsx';
import { pageAlt } from './PageStrip.jsx';

export default function CaptureStep({ images, sentCount = 0, statuses = {}, onAdd, onRemove, onToggleExclude, onRead, onScan, onNativeScan, error }) {
  return (
    <>
      <section className={`card${images.length === 0 ? ' empty-state' : ''}`}>
        {images.length === 0 && (
          <span className="icon-badge" aria-hidden="true"><Icon name="doc" size={36} /></span>
        )}
        <h2>Photograph the documents</h2>
        <p className="supporting">Photos are sent for reading in small groups as you add them.</p>
        <div style={{ display: 'grid', gap: 12, width: '100%', marginTop: 16 }}>
          {onNativeScan && (
            <button type="button" className="btn btn--filled btn--block btn--icon-lead" onClick={onNativeScan}>
              <Icon name="camera" size={18} />Scan with iPhone scanner
            </button>
          )}
          <button
            type="button"
            className={`btn btn--block btn--icon-lead ${onNativeScan ? 'btn--tonal' : 'btn--filled'}`}
            onClick={onScan}
          >
            <Icon name="camera" size={18} />Scan with camera
          </button>
          <label className="btn btn--outlined btn--block btn--icon-lead">
            <Icon name="image" size={18} />Take or choose photos
            <input
              type="file"
              accept="image/*"
              capture="environment"
              multiple
              className="sr-only"
              onChange={(e) => { onAdd([...e.target.files]); e.target.value = ''; }}
            />
          </label>
        </div>
      </section>

      {images.length > 0 && (
        <ul className="thumbs">
          {images.map((img, i) => {
            const page = i + 1;
            const status = statuses[page] ?? 'ok';
            return (
              <li key={img.previewUrl + i} className={`thumb thumb--${status}`}>
                <div className="thumb__frame">
                  <img src={img.previewUrl} alt={pageAlt(page, status)} />
                  <span className="thumbs__num" aria-hidden="true">{page}</span>
                  {i < sentCount
                    ? <span className="thumbs__badge thumbs__badge--sent" role="img" aria-label="sent for reading"><Icon name="check" size={16} /></span>
                    : <button type="button" className="thumbs__badge" onClick={() => onRemove(i)} aria-label={`Remove page ${page}`}><Icon name="close" size={16} /></button>}
                  {status === 'other' && <span className="thumb__tag">Other patient?</span>}
                  {status === 'empty' && <span className="thumb__tag thumb__tag--amber">Nothing read</span>}
                  {status === 'excluded' && <span className="thumb__tag thumb__tag--muted">Excluded</span>}
                </div>
                {(status === 'other' || status === 'empty') && (
                  <button type="button" className="btn btn--text btn--small" onClick={() => onToggleExclude(page)} aria-label={`Exclude page ${page}`}>Exclude</button>
                )}
                {status === 'excluded' && (
                  <button type="button" className="btn btn--text btn--small" onClick={() => onToggleExclude(page)} aria-label={`Include page ${page} again`}>Include</button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {error && (
        <div className="banner banner--error" role="alert">
          <Icon name="error" />
          <p>{error}</p>
        </div>
      )}

      <div className="bottom-bar">
        <div className="bottom-bar__inner">
          <button type="button" className="btn btn--filled" disabled={images.length === 0} onClick={onRead}>
            {error ? 'Retry reading' : 'Read documents'}
          </button>
        </div>
      </div>
    </>
  );
}
