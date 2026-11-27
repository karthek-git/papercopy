import ItemRow from './ItemRow.jsx';
import KeyboardActions from './KeyboardActions.jsx';
import Icon from '../ui/Icon.jsx';
import CopyButton from '../ui/CopyButton.jsx';
import { formatReportText, formatSectionText } from '@shared/review.js';
import { flagMessage } from '@shared/flags.js';
import { t } from '@shared/i18n.js';

const SECTIONS = [
  ['sec.diagnoses', 'diagnosis', 'diagnoses'],
  ['sec.medications', 'medication', 'medications'],
  ['sec.allergies', 'allergy', 'allergies'],
  ['sec.followups', 'followup', 'followups'],
  ['sec.freetext', 'freetext', 'freetext'],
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
  const renderItem = (kind) => (item) => (
    <ItemRow
      key={item.id}
      kind={kind}
      item={item}
      checked={selected.has(item.id)}
      onToggle={(id) => onToggle(patient.id, id)}
      onShowScan={onShowScan}
    />
  );
  return (
    <section className="card" aria-label={patient.name}>
      <div className="card__header">
        <span className="avatar" aria-hidden="true">{initials(patient.name)}</span>
        <div className="card__title">
          <h2>{patient.name}</h2>
          <p className="muted">{t('born', { dob: patient.dob ?? t('common.unknown') })}</p>
        </div>
      </div>
      <div className="card__actions">
        <CopyButton
          variant="tonal"
          disabled={selectedIds.length === 0}
          getText={() => formatReportText(patient, selectedIds, flags)}
        >
          {t('card.copyReport')}
        </CopyButton>
      </div>
      {flags.length > 0 && (
        <div className="banner banner--warning">
          <Icon name="warning" />
          <div>
            <h3>{t('card.check')}</h3>
            <ul>{flags.map((f) => <li key={f.id}>{flagMessage(f)}</li>)}</ul>
          </div>
        </div>
      )}
      {SECTIONS.map(([titleKey, kind, key]) => (patient[key]?.length ? (
        <div key={key}>
          <div className="section-head">
            <h3 className="section-title">{t(titleKey)}</h3>
            <CopyButton
              disabled={!patient[key].some((item) => selected.has(item.id))}
              getText={() => formatSectionText(kind, patient[key].filter((item) => selected.has(item.id)))}
            >
              {t('card.copySection')}
            </CopyButton>
          </div>
          <ul className="items">
            {patient[key].filter((item) => item.reconcile?.role !== 'superseded').map(renderItem(kind))}
          </ul>
          {patient[key].some((item) => item.reconcile?.role === 'superseded') && (
            <details className="earlier">
              <summary>
                {t('card.earlier', { count: patient[key].filter((item) => item.reconcile?.role === 'superseded').length })}
              </summary>
              <ul className="items">
                {patient[key].filter((item) => item.reconcile?.role === 'superseded').map(renderItem(kind))}
              </ul>
            </details>
          )}
        </div>
      ) : null))}
      <KeyboardActions patient={patient} selectedIds={selectedIds} />
    </section>
  );
}
