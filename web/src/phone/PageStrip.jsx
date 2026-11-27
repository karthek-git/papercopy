/** Small page thumbnails at the top of the review: red = may belong to another patient, amber = nothing read. */
export function pageStatus(page, analysis, excluded) {
  if (excluded.has(page)) return 'excluded';
  if (analysis.otherPages.includes(page)) return 'other';
  if (analysis.unassignedPages.includes(page)) return 'empty';
  return 'ok';
}

export function pageAlt(page, status) {
  if (status === 'other') return `Page ${page}, may belong to another patient`;
  if (status === 'empty') return `Page ${page}, nothing could be read`;
  if (status === 'excluded') return `Page ${page}, excluded`;
  return `Page ${page}`;
}

export default function PageStrip({ images, analysis, excluded, onOpen }) {
  if (images.length === 0) return null;
  return (
    <ul className="pagestrip" aria-label="Scanned pages">
      {images.map((image, i) => {
        const page = i + 1;
        const status = pageStatus(page, analysis, excluded);
        return (
          <li key={image.previewUrl + i} className={`pagestrip__item pagestrip__item--${status}`}>
            <button type="button" onClick={() => onOpen(page)} aria-label={`Open page ${page}`}>
              <img src={image.previewUrl} alt={pageAlt(page, status)} />
            </button>
            <span className="pagestrip__num">{page}</span>
          </li>
        );
      })}
    </ul>
  );
}
