import { useEffect, useRef, useState } from 'react';
import { ScanDetector } from '@shared/scanDetect.js';
import { createCamera as realCreateCamera } from '../lib/camera.js';
import { useModal } from '../ui/useModal.js';
import Icon from '../ui/Icon.jsx';

const POLL_MS = 150;

function FinishedDialog({ onDone, onKeep }) {
  const ref = useRef(null);
  useModal(ref);
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-label="Finished scanning?"
      onCancel={(e) => { e.preventDefault(); onKeep(); }}
    >
      <h2>Finished scanning?</h2>
      <p>No new page for 10 seconds.</p>
      <div className="dialog__actions">
        <button type="button" className="btn btn--text" onClick={onKeep}>Keep scanning</button>
        <button type="button" className="btn btn--text" onClick={onDone}>Done</button>
      </div>
    </dialog>
  );
}

/**
 * Live camera: captures each steady, sharp, new page automatically (and on the Capture button),
 * hands every page to the parent, and asks "Finished scanning?" after 10 s with no new page.
 */
export default function LiveScan({
  createCamera = realCreateCamera,
  pages,
  sentCount,
  onPage,
  onRemove,
  onDone,
  onCancel,
  now = () => Date.now(),
  detectorOptions,
}) {
  const stage = useRef(null);
  const [status, setStatus] = useState('starting'); // starting | ready | error
  const [error, setError] = useState(null);
  const [flash, setFlash] = useState(false);
  const [idle, setIdle] = useState(false);
  const live = useRef({ camera: null, detector: new ScanDetector(detectorOptions), lastFrame: null, busy: false });
  const handlers = useRef({ onPage });
  handlers.current = { onPage };

  async function capture(frame) {
    const state = live.current;
    if (state.busy || !state.camera) return;
    state.busy = true;
    try {
      const page = await state.camera.capturePage();
      handlers.current.onPage(page);
      setFlash(true);
      setTimeout(() => setFlash(false), 250);
    } catch (e) {
      setError(e.message);
    } finally {
      state.busy = false;
    }
    return frame;
  }

  useEffect(() => {
    let cancelled = false;
    let timer = null;
    const state = live.current;

    createCamera().then(
      (camera) => {
        if (cancelled) {
          camera.stop();
          return;
        }
        state.camera = camera;
        stage.current?.appendChild(camera.video);
        setStatus('ready');
        timer = setInterval(() => {
          const frame = { t: now(), ...camera.grabFrame() };
          state.lastFrame = frame;
          const { event } = state.detector.feed(frame);
          if (event === 'capture') capture(frame);
          if (event === 'idle') setIdle(true);
        }, POLL_MS);
      },
      (e) => {
        if (cancelled) return;
        setError(e.message);
        setStatus('error');
      },
    );

    return () => {
      cancelled = true;
      clearInterval(timer);
      state.camera?.stop();
      state.camera = null;
    };
    // The camera is opened once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function manualCapture() {
    const frame = live.current.lastFrame ?? { t: now(), grey: new Uint8Array(0), width: 0, height: 0 };
    live.current.detector.markCaptured(frame);
    capture(frame);
  }

  // A capture may still be running when Done is tapped: wait for it so that page is not lost.
  async function finish() {
    while (live.current.busy) await new Promise((resolve) => setTimeout(resolve, 25));
    onDone();
  }

  function keepScanning() {
    live.current.detector.dismissIdle(now());
    setIdle(false);
  }

  if (status === 'error') {
    return (
      <section className="card">
        <h2>Scan with camera</h2>
        <div className="banner banner--error" role="alert">
          <Icon name="error" />
          <p>{error}</p>
        </div>
        <button type="button" className="btn btn--outlined" style={{ marginTop: 12 }} onClick={onCancel}>Use the file picker instead</button>
      </section>
    );
  }

  return (
    <section className="livescan">
      <div>
        <h2>Scan with camera</h2>
        <p className="supporting">Hold each page still, then turn to the next. Photos are sent for reading as you scan.</p>
      </div>
      <div className="livescan__stage" ref={stage}>
        {status === 'starting' && <p>Checking the camera…</p>}
        {flash && <div className="livescan__flash" aria-hidden="true" />}
      </div>
      <p role="status" className="muted">
        {pages.length} {pages.length === 1 ? 'page' : 'pages'}, {sentCount} sent for reading
      </p>
      {pages.length > 0 && (
        <ul className="thumbs">
          {pages.map((page, i) => (
            <li key={page.previewUrl + i}>
              <img src={page.previewUrl} alt={`Scanned page ${i + 1}`} />
              <span className="thumbs__num" aria-hidden="true">{i + 1}</span>
              {i < sentCount
                ? <span className="thumbs__badge thumbs__badge--sent" role="img" aria-label="sent for reading"><Icon name="check" size={16} /></span>
                : <button type="button" className="thumbs__badge" onClick={() => onRemove(i)} aria-label={`Remove page ${i + 1}`}><Icon name="close" size={16} /></button>}
            </li>
          ))}
        </ul>
      )}
      {error && (
        <div className="banner banner--error" role="alert">
          <Icon name="error" />
          <p>{error}</p>
        </div>
      )}
      <div className="livescan__actions">
        <button type="button" className="btn btn--text" onClick={onCancel}>Cancel scanning</button>
        <button type="button" className="btn btn--tonal btn--icon-lead" onClick={manualCapture} disabled={status !== 'ready'}>
          <Icon name="camera" size={18} />Capture
        </button>
        <button type="button" className="btn btn--filled" onClick={finish}>Done</button>
      </div>
      {idle && <FinishedDialog onDone={finish} onKeep={keepScanning} />}
    </section>
  );
}
