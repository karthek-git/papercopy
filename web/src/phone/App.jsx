import { useEffect, useMemo, useState } from 'react';
import { encryptJson } from '@shared/crypto.js';
import { safetyFlags } from '@shared/flags.js';
import { confirmedPayload, initialSelection } from '@shared/review.js';
import { analyzePages, filterExcludedPages } from '@shared/pages.js';
import { reconcilePatients } from '@shared/reconcile.js';
import { t } from '@shared/i18n.js';
import { I18nProvider, LanguageSelect, useI18n } from '../i18n/I18nProvider.jsx';
import { clearKeyboard, isNativeScanner, scanWithNativeScanner } from '@shared/bridge.js';
import { extract, fetchHealth } from '../lib/api.js';
import { resizeImage } from '../lib/resizeImage.js';
import { ExtractionQueue } from '../lib/extractionQueue.js';
import { sendToPc } from '../lib/relayClient.js';
import { usePairing } from './usePairing.js';
import CaptureStep from './CaptureStep.jsx';
import LiveScan from './LiveScan.jsx';
import ReviewStep from './ReviewStep.jsx';
import ScanViewer from './ScanViewer.jsx';
import PairTab from './PairTab.jsx';
import HomeScreen from './HomeScreen.jsx';
import NavigationBar from '../ui/NavigationBar.jsx';
import ConfirmDialog from '../ui/ConfirmDialog.jsx';
import { pageStatus } from './PageStrip.jsx';
import Icon from '../ui/Icon.jsx';
import '../styles.css';

const makeQueue = () => new ExtractionQueue({ extract: (images, options) => extract(images, options), batchSize: 3, concurrency: 2 });

function PhoneApp() {
  useI18n(); // re-render everything below when the language changes
  const pairing = usePairing();
  const [queue, setQueue] = useState(makeQueue);
  const [queueState, setQueueState] = useState({ added: 0, sent: 0, batches: [] });
  const [provider, setProvider] = useState(null);
  const [step, setStep] = useState('capture'); // capture | scan | reading | review | sent
  const [images, setImages] = useState([]);
  const [allPatients, setAllPatients] = useState([]);
  const [excluded, setExcluded] = useState(() => new Set());
  const [scope, setScope] = useState(null); // null (not chosen yet) | 'only' | 'all'
  const [selected, setSelected] = useState({});
  const [viewer, setViewer] = useState(null);
  const [sending, setSending] = useState(false);
  const [tab, setTab] = useState('scan'); // scan | pair
  const [returnToScan, setReturnToScan] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchHealth().then((h) => setProvider(h.provider)).catch(() => setProvider('unavailable'));
  }, []);

  useEffect(() => queue.onChange(setQueueState), [queue]);

  const keptPatients = useMemo(() => filterExcludedPages(allPatients, excluded), [allPatients, excluded]);
  const analysis = useMemo(() => analyzePages(keptPatients, queueState.added), [keptPatients, queueState.added]);
  const patients = useMemo(
    () => (scope === 'only' ? keptPatients.filter((p) => p.id === analysis.mainPatientId) : keptPatients),
    [keptPatients, scope, analysis.mainPatientId],
  );
  const needsChoice = keptPatients.length > 1 && scope === null;
  const flagsByPatient = useMemo(
    () => Object.fromEntries(patients.map((p) => [p.id, safetyFlags(p)])),
    [patients],
  );
  const statuses = useMemo(
    () => Object.fromEntries(images.map((_, i) => [i + 1, allPatients.length ? pageStatus(i + 1, analysis, excluded) : 'ok'])),
    [images, allPatients.length, analysis, excluded],
  );

  function toggleExclude(page) {
    setExcluded((current) => {
      const next = new Set(current);
      if (next.has(page)) next.delete(page); else next.add(page);
      return next;
    });
  }

  async function addFiles(files) {
    setError(null);
    try {
      const resized = await Promise.all(files.map((f) => resizeImage(f)));
      resized.forEach(addPage);
    } catch (e) {
      setError(e.message);
    }
  }

  function addPage(page) {
    setImages((current) => [...current, page]);
    queue.add(page);
  }

  function removeImage(index) {
    if (!queue.removeUnsent(index)) return; // pages already sent for reading cannot be taken back
    setImages((current) => {
      URL.revokeObjectURL?.(current[index]?.previewUrl);
      return current.filter((_, i) => i !== index);
    });
  }

  async function readDocuments() {
    setError(null);
    if (queue.state().added === 0) {
      setError(t('capture.needPage'));
      setStep('capture');
      return;
    }
    setStep('reading');
    try {
      queue.retryFailed();
      const result = await queue.result();
      const reconciled = reconcilePatients(result.patients);
      setAllPatients(reconciled);
      setScope(null);
      setSelected(Object.fromEntries(reconciled.map((p) => [p.id, initialSelection(p)])));
      setStep('review');
    } catch (e) {
      setError(e.message);
      setStep('capture');
    }
  }

  async function nativeScan() {
    setError(null);
    try {
      const scanned = await scanWithNativeScanner();
      if (scanned.length === 0) return; // cancelled in the scanner
      scanned.forEach((page) => addPage({ ...page, previewUrl: `data:${page.mediaType};base64,${page.data}` }));
      await readDocuments();
    } catch (e) {
      setError(e.message);
    }
  }

  function toggle(patientId, itemId) {
    setSelected((current) => {
      const ids = new Set(current[patientId] ?? []);
      if (ids.has(itemId)) ids.delete(itemId); else ids.add(itemId);
      return { ...current, [patientId]: [...ids] };
    });
  }

  /** Forgets every page, result and choice (not the pairing). */
  function clearScan() {
    images.forEach((img) => URL.revokeObjectURL?.(img.previewUrl));
    setImages([]);
    setQueue(makeQueue());
    setAllPatients([]);
    setExcluded(new Set());
    setScope(null);
    setSelected({});
    setViewer(null);
    clearKeyboard();
  }

  function startNewScan() {
    clearScan();
    setError(null);
    setStep('capture');
    setTab('scan');
  }

  function openPair(fromReview) {
    setReturnToScan(fromReview);
    setTab('pair');
  }

  function handlePair(text) {
    const problem = pairing.pairFromLink(text);
    if (!problem && returnToScan) {
      setReturnToScan(false);
      setTab('scan');
    }
    return problem;
  }

  async function send() {
    setSending(true);
    setError(null);
    try {
      const payload = confirmedPayload(patients, selected, flagsByPatient);
      const ciphertext = await encryptJson(pairing.key, { ...payload, provider });
      await sendToPc({ session: pairing.session, ciphertext });
      clearScan();
      pairing.forget();
      setStep('sent');
    } catch (e) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="app">
      {!(tab === 'scan' && step === 'scan') && <header className="top-app-bar">
        <h1>Paper-to-PC</h1>
        <LanguageSelect />
      </header>}
      {tab === 'pair' && <PairTab paired={pairing.paired} onPair={handlePair} onDisconnect={pairing.forget} />}
      {tab === 'scan' && (
        <>
          {step === 'reading' && (
            <section className="card reading">
              <div className="progress" aria-hidden="true" />
              <h2>{t('reading.title')}</h2>
              <p role="status" className="supporting">
                {t('reading.status')}
                {queueState.batches.length > 0 && t('reading.progress', { done: queueState.batches.filter((b) => b.status === 'done').length, total: queueState.batches.length })}
              </p>
            </section>
          )}
          {step === 'capture' && images.length === 0 && (
            <HomeScreen
              onNewScan={() => { setError(null); setStep('scan'); }}
              onAdd={addFiles}
              onNativeScan={isNativeScanner() ? nativeScan : undefined}
              error={error}
            />
          )}
          {step === 'capture' && images.length > 0 && (
            <CaptureStep
              images={images}
              sentCount={queueState.sent}
              onAdd={addFiles}
              onRemove={removeImage}
              onToggleExclude={toggleExclude}
              statuses={statuses}
              onRead={readDocuments}
              onScan={() => { setError(null); setStep('scan'); }}
              onNativeScan={isNativeScanner() ? nativeScan : undefined}
              error={error}
            />
          )}
          {step === 'scan' && (
            <LiveScan
              pages={images}
              sentCount={queueState.sent}
              onPage={addPage}
              onRemove={removeImage}
              onDone={readDocuments}
              onCancel={() => setStep('capture')}
            />
          )}
          {step === 'review' && (
            <ReviewStep
              patients={patients}
              keptPatients={keptPatients}
              analysis={analysis}
              images={images}
              excluded={excluded}
              scope={scope}
              needsChoice={needsChoice}
              onScope={setScope}
              onScanMore={() => setStep('capture')}
              onOpenPage={(page) => setViewer({ page, bbox: null })}
              selected={selected}
              flagsByPatient={flagsByPatient}
              onToggle={toggle}
              onShowScan={(item) => setViewer({ page: item.source?.page, bbox: item.source?.bbox })}
              demo={provider === 'demo'}
              paired={pairing.paired}
              sending={sending}
              error={error}
              onSend={send}
              onPair={() => openPair(true)}
              onNewScan={() => setConfirmNew(true)}
            />
          )}
          {step === 'sent' && (
            <>
              <div className="banner banner--success">
                <Icon name="check" />
                <p role="status">{t('sent.text')}</p>
              </div>
              <button type="button" className="btn btn--filled btn--icon-lead" onClick={startNewScan}>
                <Icon name="camera" size={18} />{t('home.newScan')}
              </button>
            </>
          )}
        </>
      )}
      {!(tab === 'scan' && step === 'scan') && <NavigationBar tab={tab} onChange={setTab} paired={pairing.paired} />}
      {confirmNew && (
        <ConfirmDialog
          title={t('confirmNew.title')}
          text={t('confirmNew.text')}
          confirmLabel={t('confirmNew.ok')}
          onConfirm={() => { setConfirmNew(false); startNewScan(); }}
          onCancel={() => setConfirmNew(false)}
        />
      )}
      {viewer && <ScanViewer images={images} page={viewer.page} bbox={viewer.bbox} onClose={() => setViewer(null)} />}
    </main>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <PhoneApp />
    </I18nProvider>
  );
}
