import PatientCard from './PatientCard.jsx';

export default function ReviewStep({ patients, selected, flagsByPatient, onToggle, onShowScan, demo, paired, sending, error, onSend }) {
  return (
    <section>
      <h2>2. Check and copy</h2>
      {demo && (
        <p className="warning" role="alert">
          Demo mode: these results are sample data, not read from your photos.
        </p>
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
      {error && <p className="error" role="alert">{error}</p>}
      {paired ? (
        <button type="button" className="primary" disabled={sending} onClick={onSend}>
          {sending ? 'Sending…' : 'Confirm and send to PC'}
        </button>
      ) : (
        <p className="muted">Not paired with a PC. You can still copy items.</p>
      )}
    </section>
  );
}
