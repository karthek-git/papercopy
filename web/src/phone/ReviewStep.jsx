import PatientCard from './PatientCard.jsx';
import Icon from '../ui/Icon.jsx';

export default function ReviewStep({ patients, selected, flagsByPatient, onToggle, onShowScan, demo, paired, sending, error, onSend }) {
  return (
    <>
      <h2>Check and copy</h2>
      {demo && (
        <div className="banner banner--error" role="alert">
          <Icon name="warning" />
          <p>Demo mode: these results are sample data, not read from your photos.</p>
        </div>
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
      <div className="bottom-bar">
        <div className="bottom-bar__inner">
          {paired ? (
            <button type="button" className="btn btn--filled btn--icon-lead" disabled={sending} onClick={onSend}>
              <Icon name="send" size={18} />
              {sending ? 'Sending…' : 'Confirm and send to PC'}
            </button>
          ) : (
            <p className="muted">Not paired with a PC. You can still copy items.</p>
          )}
        </div>
      </div>
    </>
  );
}
