import Icon from '../ui/Icon.jsx';

export default function CaptureStep({ images, sentCount = 0, onAdd, onRemove, onRead, onScan, onNativeScan, error }) {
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
          {images.map((img, i) => (
            <li key={img.previewUrl + i}>
              <img src={img.previewUrl} alt={`Page ${i + 1}`} />
              <span className="thumbs__num" aria-hidden="true">{i + 1}</span>
              {i < sentCount
                ? <span className="thumbs__badge thumbs__badge--sent" role="img" aria-label="sent for reading"><Icon name="check" size={16} /></span>
                : <button type="button" className="thumbs__badge" onClick={() => onRemove(i)} aria-label={`Remove page ${i + 1}`}><Icon name="close" size={16} /></button>}
            </li>
          ))}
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
