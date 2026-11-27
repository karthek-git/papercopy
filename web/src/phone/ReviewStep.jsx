import PatientCard from './PatientCard.jsx';
import PageStrip from './PageStrip.jsx';
import { t } from '@shared/i18n.js';
import { tParts } from '@shared/i18n.js';
import Icon from '../ui/Icon.jsx';

function MixedBanner({ keptPatients, analysis, imageCount, scope, onScope, onScanMore }) {
  const nameOf = (id) => keptPatients.find((p) => p.id === id)?.name ?? t('mixed.another');
  const mainId = analysis.mainPatientId ?? keptPatients[0]?.id;
  const main = nameOf(mainId);
  const mainPages = (analysis.patientPages[mainId] ?? []).filter((n) => n <= imageCount).length;
  const otherPages = analysis.otherPages.filter((n) => n <= imageCount);
  const otherNames = [...new Set(otherPages.map((page) => nameOf(analysis.pageOwner[page])))];
  const everyone = keptPatients.map((p) => p.name).join(', ');
  const pagesWord = (n) => t('pages', { count: n });
  return (
    <section className="banner banner--error banner--stack" aria-label={t('mixed.label')}>
      <Icon name="warning" />
      <div>
        <h3>{t('mixed.title')}</h3>
        {otherPages.length > 0 ? (
          <p>
            {tParts('mixed.most', {
              pages: pagesWord(mainPages),
              main: <strong>{main}</strong>,
              others: pagesWord(otherPages.length),
              list: otherPages.join(', '),
              names: <strong>{otherNames.join(', ')}</strong>,
            }).map((part, i) => <span key={i}>{part}</span>)}
          </p>
        ) : (
          <p>{t('mixed.several', { names: everyone })}</p>
        )}
        {scope === 'only' && <p className="banner__status">{t('mixed.showingOnly', { name: main })}</p>}
        {scope === 'all' && <p className="banner__status">{t('mixed.including')}</p>}
        <div className="banner__actions">
          {scope !== 'only' && (
            <button type="button" className="btn btn--filled btn--small" onClick={() => onScope('only')}>{t('mixed.only', { name: main })}</button>
          )}
          {scope !== 'all' && (
            <button type="button" className="btn btn--tonal btn--small" onClick={() => onScope('all')}>{t('mixed.all')}</button>
          )}
          <button type="button" className="btn btn--text btn--small" onClick={onScanMore}>{t('mixed.scanOther')}</button>
        </div>
      </div>
    </section>
  );
}

export default function ReviewStep({
  patients, keptPatients, analysis, images, excluded, scope, needsChoice,
  selected, flagsByPatient, onToggle, onShowScan, onOpenPage, onScope, onScanMore,
  demo, paired, sending, error, onSend, onPair, onNewScan,
}) {
  return (
    <>
      <div className="section-row">
        <h2>{t('review.title')}</h2>
        <button type="button" className="btn btn--text btn--small btn--icon-lead" onClick={onNewScan}>
          <Icon name="camera" size={18} />{t('home.newScan')}
        </button>
      </div>
      {demo && (
        <div className="banner banner--error" role="alert">
          <Icon name="warning" />
          <p>{t('review.demo')}</p>
        </div>
      )}
      <PageStrip images={images} analysis={analysis} excluded={excluded} onOpen={onOpenPage} />
      {keptPatients.length > 1 && (
        <MixedBanner keptPatients={keptPatients} analysis={analysis} imageCount={images.length} scope={scope} onScope={onScope} onScanMore={onScanMore} />
      )}
      {patients.map((p) => (
        <PatientCard
          key={p.id}
          patient={p}
          selectedIds={selected[p.id] ?? []}
          flags={flagsByPatient[p.id] ?? []}
          onToggle={onToggle}
          onShowScan={onShowScan}
        />
      ))}
      {error && (
        <div className="banner banner--error" role="alert">
          <Icon name="error" />
          <p>{error}</p>
        </div>
      )}
      <div className="fab-bar">
        <div className="fab-bar__inner">
          {paired && needsChoice && <p className="fab-bar__hint">{t('review.chooseFirst')}</p>}
          {!paired && <p className="fab-bar__hint">{t('review.copyHint')}</p>}
          {paired ? (
            <button type="button" className="btn btn--filled btn--fab btn--icon-lead" disabled={sending || needsChoice} onClick={onSend}>
              <Icon name="send" size={18} />
              {sending ? t('review.sending') : t('review.send')}
            </button>
          ) : (
            <button type="button" className="btn btn--tonal btn--fab btn--icon-lead" onClick={onPair}>
              <Icon name="qr" size={18} />{t('review.pair')}
            </button>
          )}
        </div>
      </div>
    </>
  );
}
