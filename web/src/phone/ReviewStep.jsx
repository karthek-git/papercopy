import PatientCard from './PatientCard.jsx';
import PageStrip from './PageStrip.jsx';
import Icon from '../ui/Icon.jsx';

function MixedBanner({ keptPatients, analysis, imageCount, scope, onScope, onScanMore }) {
  const nameOf = (id) => keptPatients.find((p) => p.id === id)?.name ?? 'another patient';
  const mainId = analysis.mainPatientId ?? keptPatients[0]?.id;
  const main = nameOf(mainId);
  const mainPages = (analysis.patientPages[mainId] ?? []).filter((n) => n <= imageCount).length;
  const otherPages = analysis.otherPages.filter((n) => n <= imageCount);
  const otherNames = [...new Set(otherPages.map((page) => nameOf(analysis.pageOwner[page])))];
  const everyone = keptPatients.map((p) => p.name).join(', ');
  const pagesWord = (n) => `${n} ${n === 1 ? 'page' : 'pages'}`;
  return (
    <section className="banner banner--error banner--stack" aria-label="More than one patient">
      <Icon name="warning" />
      <div>
        <h3>Pages from more than one patient</h3>
        {otherPages.length > 0 ? (
          <p>
            Most pages ({pagesWord(mainPages)}) are about <strong>{main}</strong>.{' '}
            {pagesWord(otherPages.length)} ({otherPages.join(', ')}) look like <strong>{otherNames.join(', ')}</strong>. They are marked red below.
          </p>
        ) : (
          <p>More than one patient was found in these pages: {everyone}. Please check that all of them belong in this record.</p>
        )}
        {scope === 'only' && <p className="banner__status">Showing only {main}.</p>}
        {scope === 'all' && <p className="banner__status">Including everyone.</p>}
        <div className="banner__actions">
          {scope !== 'only' && (
            <button type="button" className="btn btn--filled btn--small" onClick={() => onScope('only')}>Only {main}</button>
          )}
          {scope !== 'all' && (
            <button type="button" className="btn btn--tonal btn--small" onClick={() => onScope('all')}>Include everyone</button>
          )}
          <button type="button" className="btn btn--text btn--small" onClick={onScanMore}>Scan other pages</button>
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
        <h2>Check and copy</h2>
        <button type="button" className="btn btn--text btn--small btn--icon-lead" onClick={onNewScan}>
          <Icon name="camera" size={18} />New scan
        </button>
      </div>
      {demo && (
        <div className="banner banner--error" role="alert">
          <Icon name="warning" />
          <p>Demo mode: these results are sample data, not read from your photos.</p>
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
          {paired && needsChoice && <p className="fab-bar__hint">Choose which patients to include first.</p>}
          {!paired && <p className="fab-bar__hint">Copy items above, or send them to a PC.</p>}
          {paired ? (
            <button type="button" className="btn btn--filled btn--fab btn--icon-lead" disabled={sending || needsChoice} onClick={onSend}>
              <Icon name="send" size={18} />
              {sending ? 'Sending…' : 'Confirm and send to PC'}
            </button>
          ) : (
            <button type="button" className="btn btn--tonal btn--fab btn--icon-lead" onClick={onPair}>
              <Icon name="qr" size={18} />Pair with a PC
            </button>
          )}
        </div>
      </div>
    </>
  );
}
