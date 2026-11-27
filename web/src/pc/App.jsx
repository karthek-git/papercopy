import { useEffect, useMemo, useState } from 'react';
import { toFhirBundle } from '@shared/fhir.js';
import { usePcSession } from './usePcSession.js';
import PairingQr from './PairingQr.jsx';
import ResultView from './ResultView.jsx';
import DiffPanel from './DiffPanel.jsx';
import Icon from '../ui/Icon.jsx';
import '../styles.css';

const NO_ALLERGY = /keine\s+(bekannt|allergie)|\bnka\b/i;

async function readDump() {
  try {
    const res = await fetch('/mock-fhir/_dump');
    return res.ok ? await res.json() : {};
  } catch {
    return {};
  }
}

function bundlesFor(payload, sessionId, confirmedAt) {
  return payload.patients
    .filter((p) => (payload.confirmedIds[p.id] ?? []).length > 0)
    .map((p) => toFhirBundle(p, payload.confirmedIds[p.id], { scanId: sessionId, confirmedAt }));
}

function notWritten(payload) {
  return payload.patients.flatMap((p) => [
    ...p.followups.map((i) => `${p.name}: ${i.text}`),
    ...p.freetext.map((i) => `${p.name}: ${i.text}`),
    ...p.allergies.filter((i) => NO_ALLERGY.test(i.text)).map((i) => `${p.name}: ${i.text}`),
  ]);
}

export default function App() {
  const session = usePcSession();
  const { payload, sessionId } = session;
  const [before, setBefore] = useState(null);
  const [after, setAfter] = useState(null);
  const [writing, setWriting] = useState(false);
  const [writeError, setWriteError] = useState(null);

  useEffect(() => {
    setAfter(null);
    setWriteError(null);
    if (payload) readDump().then(setBefore);
  }, [payload]);

  const pending = useMemo(() => {
    if (!payload) return {};
    const out = {};
    for (const bundle of bundlesFor(payload, sessionId, 'preview')) {
      for (const { resource } of bundle.entry) (out[resource.resourceType] ??= []).push(resource);
    }
    return out;
  }, [payload, sessionId]);

  async function write() {
    setWriting(true);
    setWriteError(null);
    try {
      for (const bundle of bundlesFor(payload, sessionId, new Date().toISOString())) {
        const res = await fetch('/mock-fhir', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(bundle),
        });
        if (!res.ok) throw new Error(`The record rejected the data (${res.status})`);
      }
      setAfter(await readDump());
    } catch (e) {
      setWriteError(e.message);
    } finally {
      setWriting(false);
    }
  }

  const extra = payload ? notWritten(payload) : [];

  return (
    <main className="app app--wide">
      <header className="top-app-bar">
        <span className="top-app-bar__logo" aria-hidden="true"><Icon name="doc" /></span>
        <div>
          <h1>Paper-to-PC</h1>
          <p className="subtitle">Hospital PC</p>
        </div>
      </header>

      {session.status === 'waiting' && (
        <>
          <PairingQr phoneUrl={session.phoneUrl} />
          <button type="button" className="btn btn--outlined" onClick={session.rotate}>New scan</button>
        </>
      )}
      {session.status === 'error' && (
        <section className="card">
          <div className="banner banner--error" role="alert">
            <Icon name="error" />
            <p>{session.error}</p>
          </div>
          <button type="button" className="btn btn--filled" style={{ marginTop: 12 }} onClick={session.rotate}>New scan</button>
        </section>
      )}
      {session.status === 'received' && payload && (
        <>
          {payload.provider === 'demo' && (
            <div className="banner banner--error" role="alert">
              <Icon name="warning" />
              <p>Demo data: these results are sample data, not read from the doctor's photos.</p>
            </div>
          )}
          <ResultView patients={payload.patients} flags={payload.flags ?? []} />
          {extra.length > 0 && (
            <div className="banner banner--info">
              <Icon name="info" />
              <div>
                <h3>Not written to the record</h3>
                <p>These confirmed items have no place in the record yet. Please note them manually.</p>
                <ul style={{ marginTop: 8 }}>{extra.map((line) => <li key={line}>{line}</li>)}</ul>
              </div>
            </div>
          )}
          <DiffPanel before={before} after={after} pending={pending} />
          {writeError && (
            <div className="banner banner--error" role="alert">
              <Icon name="error" />
              <p>{writeError}</p>
            </div>
          )}
          {after && (
            <div className="banner banner--success">
              <Icon name="check" />
              <p role="status">Written to the record.</p>
            </div>
          )}
          <div className="bottom-bar bottom-bar--wide">
            <div className="bottom-bar__inner">
              <button type="button" className="btn btn--outlined" onClick={session.rotate}>New scan</button>
              {!after && (
                <button type="button" className="btn btn--filled btn--icon-lead" disabled={writing} onClick={write}>
                  <Icon name="send" size={18} />{writing ? 'Writing…' : 'Write to record'}
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </main>
  );
}
