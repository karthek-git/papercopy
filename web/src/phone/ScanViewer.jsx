export default function ScanViewer({ images, page, bbox, onClose }) {
  const image = images[(page ?? 1) - 1];
  const box = Array.isArray(bbox) && bbox.length === 4 ? bbox : null;
  return (
    <div className="viewer" role="dialog" aria-label={`Scan page ${page}`}>
      <button type="button" onClick={onClose}>Close</button>
      {image ? (
        <div className="viewer__page">
          <img src={image.previewUrl} alt={`Page ${page}`} />
          {box && (
            <div
              className="viewer__box"
              style={{ left: `${box[0] * 100}%`, top: `${box[1] * 100}%`, width: `${box[2] * 100}%`, height: `${box[3] * 100}%` }}
            />
          )}
        </div>
      ) : <p>This page is no longer available.</p>}
    </div>
  );
}
