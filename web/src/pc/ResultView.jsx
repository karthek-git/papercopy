import { initials } from '../phone/PatientCard.jsx';
import { flagMessage } from '@shared/flags.js';
import { t } from '@shared/i18n.js';
import Icon from '../ui/Icon.jsx';

const SECTIONS = [
  ['sec.diagnoses', 'diagnoses'],
  ['sec.medications', 'medications'],
  ['sec.allergies', 'allergies'],
  ['sec.followups', 'followups'],
  ['sec.freetext', 'freetext'],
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
            <p className="muted">{t('born', { dob: patient.dob ?? t('common.unknown') })}</p>
          </div>
        </div>
        {own.length > 0 && (
          <div className="banner banner--warning">
            <Icon name="warning" />
            <div>
              <h3>{t('card.check')}</h3>
              <ul>{own.map((f) => <li key={f.id}>{flagMessage(f)}</li>)}</ul>
            </div>
          </div>
        )}
        {SECTIONS.map(([titleKey, key]) => (patient[key]?.length ? (
          <div key={key}>
            <h3 className="section-title">{t(titleKey)}</h3>
            <ul className="items">
              {patient[key].map((item) => <li className="item" key={item.id} style={{ display: 'block', padding: '10px 0' }}>{item.text}</li>)}
            </ul>
          </div>
        ) : null))}
      </section>
    );
  });
}
