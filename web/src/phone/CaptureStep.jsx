export default function CaptureStep({ images, onAdd, onRemove, onRead, error }) {
  return (
    <section>
      <h2>1. Photograph the documents</h2>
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
      <ul className="thumbs">
        {images.map((img, i) => (
          <li key={img.previewUrl + i}>
            <img src={img.previewUrl} alt={`Page ${i + 1}`} />
            <button type="button" onClick={() => onRemove(i)} aria-label={`Remove page ${i + 1}`}>×</button>
          </li>
        ))}
      </ul>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" className="primary" disabled={images.length === 0} onClick={onRead}>Read documents</button>
    </section>
  );
}
