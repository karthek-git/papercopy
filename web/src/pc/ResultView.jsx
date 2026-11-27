import { initials } from '../phone/PatientCard.jsx';
import Icon from '../ui/Icon.jsx';

const SECTIONS = [
  ['Diagnoses', 'diagnoses'],
  ['Medications', 'medications'],
  ['Allergies', 'allergies'],
  ['Follow-ups', 'followups'],
  ['Other', 'freetext'],
];

export default function ResultView({ patients, flags }) {
  return patients.map((patient) => {
    const own = flags.filter((f) => f.patientId === patient.id);
    return (
      <section className="card" key={patient.id} aria-label={patient.name}>
        <div className="card__header">
          <span className="avatar" aria-hidden="true">{initials(patient.name)}</span>
          <div>
            <h2>{patient.name}</h2>
            <p className="muted">Born {patient.dob ?? 'unknown'}</p>
          </div>
        </div>
        {own.length > 0 && (
          <div className="banner banner--warning">
            <Icon name="warning" />
            <div>
              <h3>Please check</h3>
              <ul>{own.map((f) => <li key={f.id}>{f.message}</li>)}</ul>
            </div>
          </div>
        )}
        {SECTIONS.map(([title, key]) => (patient[key]?.length ? (
          <div key={key}>
            <h3 className="section-title">{title}</h3>
            <ul className="items">
              {patient[key].map((item) => <li className="item" key={item.id} style={{ display: 'block', padding: '10px 0' }}>{item.text}</li>)}
            </ul>
          </div>
        ) : null))}
      </section>
    );
  });
}
