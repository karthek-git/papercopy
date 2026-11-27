import ItemRow from './ItemRow.jsx';
import KeyboardActions from './KeyboardActions.jsx';
import Icon from '../ui/Icon.jsx';

const SECTIONS = [
  ['Diagnoses', 'diagnosis', 'diagnoses'],
  ['Medications', 'medication', 'medications'],
  ['Allergies', 'allergy', 'allergies'],
  ['Follow-ups', 'followup', 'followups'],
  ['Other', 'freetext', 'freetext'],
];

export function initials(name) {
  const parts = String(name ?? '').split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
}

export default function PatientCard({ patient, selectedIds, onToggle, flags, onShowScan }) {
  const selected = new Set(selectedIds);
  return (
    <section className="card" aria-label={patient.name}>
      <div className="card__header">
        <span className="avatar" aria-hidden="true">{initials(patient.name)}</span>
        <div>
          <h2>{patient.name}</h2>
          <p className="muted">Born {patient.dob ?? 'unknown'}</p>
        </div>
      </div>
      {flags.length > 0 && (
        <div className="banner banner--warning">
          <Icon name="warning" />
          <div>
            <h3>Please check</h3>
            <ul>{flags.map((f) => <li key={f.id}>{f.message}</li>)}</ul>
          </div>
        </div>
      )}
      {SECTIONS.map(([title, kind, key]) => (patient[key]?.length ? (
        <div key={key}>
          <h3 className="section-title">{title}</h3>
          <ul className="items">
            {patient[key].map((item) => (
              <ItemRow
                key={item.id}
                kind={kind}
                item={item}
                checked={selected.has(item.id)}
                onToggle={(id) => onToggle(patient.id, id)}
                onShowScan={onShowScan}
              />
            ))}
          </ul>
        </div>
      ) : null))}
      <KeyboardActions patient={patient} selectedIds={selectedIds} />
    </section>
  );
}
