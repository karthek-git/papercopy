import { useEffect, useRef } from 'react';
import { t } from '@shared/i18n.js';
import Icon from './Icon.jsx';
import { pageAlt } from '../phone/PageStrip.jsx';

/**
 * The scanned pages as ONE row that scrolls sideways and stays scrolled to the newest page.
 * Sent pages show a tick (they cannot be removed); marked pages show why (red / amber / excluded).
 */
export default function PageThumbs({ pages, sentCount = 0, statuses = {}, onRemove, onToggleExclude }) {
  const row = useRef(null);
  useEffect(() => {
    const el = row.current;
    el?.scrollTo?.({ left: el.scrollWidth, behavior: 'smooth' });
  }, [pages.length]);

  return (
    <ul ref={row} className="strip" aria-label={t('thumbs.label')}>
      {pages.map((page, i) => {
        const number = i + 1;
        const status = statuses[number] ?? 'ok';
        return (
          <li key={page.previewUrl + i} className={`thumb thumb--${status}`}>
            <div className="thumb__frame">
              <img src={page.previewUrl} alt={pageAlt(number, status)} />
              <span className="thumbs__num" aria-hidden="true">{number}</span>
              {i < sentCount
                ? <span className="thumbs__badge thumbs__badge--sent" role="img" aria-label={t('thumbs.sent')}><Icon name="check" size={16} /></span>
                : <button type="button" className="thumbs__badge" onClick={() => onRemove(i)} aria-label={t('thumbs.remove', { page: number })}><Icon name="close" size={16} /></button>}
              {status === 'other' && <span className="thumb__tag">{t('thumbs.other')}</span>}
              {status === 'empty' && <span className="thumb__tag thumb__tag--amber">{t('thumbs.empty')}</span>}
              {status === 'excluded' && <span className="thumb__tag thumb__tag--muted">{t('thumbs.excluded')}</span>}
            </div>
            {onToggleExclude && (status === 'other' || status === 'empty') && (
              <button type="button" className="btn btn--text btn--small" onClick={() => onToggleExclude(number)} aria-label={t('thumbs.excludePage', { page: number })}>{t('thumbs.exclude')}</button>
            )}
            {onToggleExclude && status === 'excluded' && (
              <button type="button" className="btn btn--text btn--small" onClick={() => onToggleExclude(number)} aria-label={t('thumbs.includePage', { page: number })}>{t('thumbs.include')}</button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
