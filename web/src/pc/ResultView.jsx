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
        <h2>{patient.name}</h2>
        <p className="muted">Born {patient.dob ?? 'unknown'}</p>
        {own.length > 0 && (
          <div className="flags">
            <h3>Please check</h3>
            <ul>{own.map((f) => <li key={f.id}>{f.message}</li>)}</ul>
          </div>
        )}
        {SECTIONS.map(([title, key]) => (patient[key]?.length ? (
          <div key={key}>
            <h3>{title}</h3>
            <ul>{patient[key].map((item) => <li key={item.id}>{item.text}</li>)}</ul>
          </div>
        ) : null))}
      </section>
    );
  });
}
