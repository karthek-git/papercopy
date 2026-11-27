import { t } from '@shared/i18n.js';

/** Small page thumbnails at the top of the review: red = may belong to another patient, amber = nothing read. */
export function pageStatus(page, analysis, excluded) {
  if (excluded.has(page)) return 'excluded';
  if (analysis.otherPages.includes(page)) return 'other';
  if (analysis.unassignedPages.includes(page)) return 'empty';
  return 'ok';
}

export function pageAlt(page, status) {
  if (status === 'other') return t('page.other', { page });
  if (status === 'empty') return t('page.empty', { page });
  if (status === 'excluded') return t('page.excluded', { page });
  return t('page.label', { page });
}

export default function PageStrip({ images, analysis, excluded, onOpen }) {
  if (images.length === 0) return null;
  return (
    <ul className="pagestrip" aria-label={t('thumbs.label')}>
      {images.map((image, i) => {
        const page = i + 1;
        const status = pageStatus(page, analysis, excluded);
        return (
          <li key={image.previewUrl + i} className={`pagestrip__item pagestrip__item--${status}`}>
            <button type="button" onClick={() => onOpen(page)} aria-label={t('page.open', { page })}>
              <img src={image.previewUrl} alt={pageAlt(page, status)} />
            </button>
            <span className="pagestrip__num">{page}</span>
          </li>
        );
      })}
    </ul>
  );
}
