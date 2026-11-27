import { useEffect, useMemo, useState } from 'react';
import { encryptJson } from '@shared/crypto.js';
import { safetyFlags } from '@shared/flags.js';
import { confirmedPayload, initialSelection } from '@shared/review.js';
import { analyzePages, filterExcludedPages } from '@shared/pages.js';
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
import PairDialog from './PairDialog.jsx';
import { pageStatus } from './PageStrip.jsx';
import Icon from '../ui/Icon.jsx';
import '../styles.css';

const makeQueue = () => new ExtractionQueue({ extract: (images, options) => extract(images, options), batchSize: 3, concurrency: 2 });

export default function App() {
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
  const [pairOpen, setPairOpen] = useState(false);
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
      setError('Scan or choose at least one page first');
      setStep('capture');
      return;
    }
    setStep('reading');
    try {
      queue.retryFailed();
      const result = await queue.result();
      setAllPatients(result.patients);
      setScope(null);
      setSelected(Object.fromEntries(result.patients.map((p) => [p.id, initialSelection(p)])));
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

  async function send() {
    setSending(true);
    setError(null);
    try {
      const payload = confirmedPayload(patients, selected, flagsByPatient);
      const ciphertext = await encryptJson(pairing.key, { ...payload, provider });
      await sendToPc({ session: pairing.session, ciphertext });
      images.forEach((img) => URL.revokeObjectURL?.(img.previewUrl));
      setImages([]);
      setQueue(makeQueue());
      setAllPatients([]);
      setExcluded(new Set());
      setScope(null);
      setSelected({});
      setViewer(null);
      pairing.forget();
      clearKeyboard();
      setStep('sent');
    } catch (e) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="app">
      <header className="top-app-bar">
        <span className="top-app-bar__logo" aria-hidden="true"><Icon name="doc" /></span>
        <div>
          <h1>Paper-to-PC</h1>
          {provider && <p className="subtitle">Reading documents with: {provider}</p>}
        </div>
      </header>
      {step === 'reading' && (
        <section className="card reading">
          <div className="progress" aria-hidden="true" />
          <h2>Reading documents</h2>
          <p role="status" className="supporting">
            Reading documents…
            {queueState.batches.length > 0 && ` batch ${queueState.batches.filter((b) => b.status === 'done').length} of ${queueState.batches.length} done`}
          </p>
        </section>
      )}
      {step === 'capture' && (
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
          onPair={() => setPairOpen(true)}
        />
      )}
      {step === 'sent' && (
        <div className="banner banner--success">
          <Icon name="check" />
          <p role="status">Sent. The photos and results were cleared from this page.</p>
        </div>
      )}
      {pairOpen && !pairing.paired && (
        <PairDialog onPair={(text) => { const problem = pairing.pairFromLink(text); if (!problem) setPairOpen(false); return problem; }} onClose={() => setPairOpen(false)} />
      )}
      {viewer && <ScanViewer images={images} page={viewer.page} bbox={viewer.bbox} onClose={() => setViewer(null)} />}
    </main>
  );
}
