import ItemRow from './ItemRow.jsx';
import KeyboardActions from './KeyboardActions.jsx';

const SECTIONS = [
  ['Diagnoses', 'diagnosis', 'diagnoses'],
  ['Medications', 'medication', 'medications'],
  ['Allergies', 'allergy', 'allergies'],
  ['Follow-ups', 'followup', 'followups'],
  ['Other', 'freetext', 'freetext'],
];

export default function PatientCard({ patient, selectedIds, onToggle, flags, onShowScan }) {
  const selected = new Set(selectedIds);
  return (
    <section className="card" aria-label={patient.name}>
      <h2>{patient.name}</h2>
      <p className="muted">Born {patient.dob ?? 'unknown'}</p>
      {flags.length > 0 && (
        <div className="flags">
          <h3>Please check</h3>
          <ul>{flags.map((f) => <li key={f.id}>{f.message}</li>)}</ul>
        </div>
      )}
      {SECTIONS.map(([title, kind, key]) => (patient[key]?.length ? (
        <div key={key}>
          <h3>{title}</h3>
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
    </section>
  );
}
