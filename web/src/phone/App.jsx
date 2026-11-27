import { useEffect, useMemo, useState } from 'react';
import { encryptJson } from '@shared/crypto.js';
import { safetyFlags } from '@shared/flags.js';
import { confirmedPayload, initialSelection } from '@shared/review.js';
import { clearKeyboard } from '@shared/bridge.js';
import { extract, fetchHealth } from '../lib/api.js';
import { resizeImage } from '../lib/resizeImage.js';
import { sendToPc } from '../lib/relayClient.js';
import { usePairing } from './usePairing.js';
import CaptureStep from './CaptureStep.jsx';
import ReviewStep from './ReviewStep.jsx';
import ScanViewer from './ScanViewer.jsx';
import '../styles.css';

export default function App() {
  const pairing = usePairing();
  const [provider, setProvider] = useState(null);
  const [step, setStep] = useState('capture'); // capture | reading | review | sent
  const [images, setImages] = useState([]);
  const [patients, setPatients] = useState([]);
  const [selected, setSelected] = useState({});
  const [viewer, setViewer] = useState(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchHealth().then((h) => setProvider(h.provider)).catch(() => setProvider('unavailable'));
  }, []);

  const flagsByPatient = useMemo(
    () => Object.fromEntries(patients.map((p) => [p.id, safetyFlags(p)])),
    [patients],
  );

  async function addFiles(files) {
    setError(null);
    try {
      const resized = await Promise.all(files.map((f) => resizeImage(f)));
      setImages((current) => [...current, ...resized]);
    } catch (e) {
      setError(e.message);
    }
  }

  function removeImage(index) {
    setImages((current) => {
      URL.revokeObjectURL?.(current[index]?.previewUrl);
      return current.filter((_, i) => i !== index);
    });
  }

  async function readDocuments() {
    setError(null);
    setStep('reading');
    try {
      const result = await extract(images.map(({ mediaType, data }) => ({ mediaType, data })));
      setPatients(result.patients);
      setSelected(Object.fromEntries(result.patients.map((p) => [p.id, initialSelection(p)])));
      setStep('review');
    } catch (e) {
      setError(e.message);
      setStep('capture');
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
      setPatients([]);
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
      <header>
        <h1>Paper-to-PC</h1>
        {provider && <p className="muted">Reading documents with: {provider}</p>}
      </header>
      {(step === 'capture' || step === 'reading') && (
        step === 'reading'
          ? <p role="status" className="spinner">Reading documents…</p>
          : <CaptureStep images={images} onAdd={addFiles} onRemove={removeImage} onRead={readDocuments} error={error} />
      )}
      {step === 'review' && (
        <ReviewStep
          patients={patients}
          selected={selected}
          flagsByPatient={flagsByPatient}
          onToggle={toggle}
          onShowScan={(item) => setViewer({ page: item.source?.page, bbox: item.source?.bbox })}
          demo={provider === 'demo'}
          paired={pairing.paired}
          sending={sending}
          error={error}
          onSend={send}
        />
      )}
      {step === 'sent' && <p role="status">Sent. The photos and results were cleared from this page.</p>}
      {viewer && <ScanViewer images={images} page={viewer.page} bbox={viewer.bbox} onClose={() => setViewer(null)} />}
    </main>
  );
}
