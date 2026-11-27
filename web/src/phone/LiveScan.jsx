import { useEffect, useRef, useState } from 'react';
import { ScanDetector } from '@shared/scanDetect.js';
import { createCamera as realCreateCamera } from '../lib/camera.js';

const POLL_MS = 150;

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
      <section>
        <h2>Scan with camera</h2>
        <p className="error" role="alert">{error}</p>
        <button type="button" onClick={onCancel}>Use the file picker instead</button>
      </section>
    );
  }

  return (
    <section className="livescan">
      <h2>Scan with camera</h2>
      <p className="muted">Hold each page still, then turn to the next. Photos are sent for reading as you scan.</p>
      <div className="livescan__stage" ref={stage}>
        {status === 'starting' && <p className="muted">Checking the camera…</p>}
        {flash && <div className="livescan__flash" aria-hidden="true" />}
      </div>
      <p role="status">{pages.length} {pages.length === 1 ? 'page' : 'pages'}, {sentCount} sent for reading</p>
      <ul className="thumbs">
        {pages.map((page, i) => (
          <li key={page.previewUrl + i}>
            <img src={page.previewUrl} alt={`Scanned page ${i + 1}`} />
            {i < sentCount
              ? <span className="thumbs__sent" role="img" aria-label="sent for reading">✓</span>
              : <button type="button" onClick={() => onRemove(i)} aria-label={`Remove page ${i + 1}`}>×</button>}
          </li>
        ))}
      </ul>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="item__actions">
        <button type="button" onClick={manualCapture} disabled={status !== 'ready'}>Capture</button>
        <button type="button" className="primary" onClick={finish}>Done</button>
      </div>
      <button type="button" className="link" onClick={onCancel}>Cancel scanning</button>
      {idle && (
        <div className="dialog" role="dialog" aria-label="Finished scanning?">
          <p>Finished scanning?</p>
          <div className="item__actions">
            <button type="button" className="primary" onClick={finish}>Done</button>
            <button type="button" onClick={keepScanning}>Keep scanning</button>
          </div>
        </div>
      )}
    </section>
  );
}
