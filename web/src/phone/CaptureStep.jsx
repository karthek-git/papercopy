export default function CaptureStep({ images, sentCount = 0, onAdd, onRemove, onRead, onScan, onNativeScan, error }) {
  return (
    <section>
      <h2>1. Photograph the documents</h2>
      <div className="item__actions">
        {onNativeScan && <button type="button" className="primary" onClick={onNativeScan}>Scan with iPhone scanner</button>}
        <button type="button" className={onNativeScan ? undefined : 'primary'} onClick={onScan}>Scan with camera</button>
        <label className="button">
          Take or choose photos
          <input
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            hidden
            onChange={(e) => { onAdd([...e.target.files]); e.target.value = ''; }}
          />
        </label>
      </div>
      <p className="muted">Photos are sent for reading in small groups as you add them.</p>
      <ul className="thumbs">
        {images.map((img, i) => (
          <li key={img.previewUrl + i}>
            <img src={img.previewUrl} alt={`Page ${i + 1}`} />
            {i < sentCount
              ? <span className="thumbs__sent" role="img" aria-label="sent for reading">✓</span>
              : <button type="button" onClick={() => onRemove(i)} aria-label={`Remove page ${i + 1}`}>×</button>}
          </li>
        ))}
      </ul>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" className="primary" disabled={images.length === 0} onClick={onRead}>
        {error ? 'Retry reading' : 'Read documents'}
      </button>
    </section>
  );
}
