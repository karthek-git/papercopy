// Pure helpers for the review screen. No DOM, no Node-only APIs.
import { flagMessage } from './flags.js';
import { statusLabel, t } from './i18n.js';

const CATEGORIES = ['diagnoses', 'medications', 'allergies', 'followups', 'freetext'];
const LOW_CONFIDENCE = 0.7;

const clean = (v) => (v === undefined || v === null ? '' : String(v));

function diagnosisSuffix(item) {
  if (item.certainty === 'excluded') return statusLabel('excluded');
  if (item.certainty === 'suspected') return statusLabel('suspected');
  if (item.status === 'resolved') return statusLabel('resolved');
  if (item.status === 'history' || item.certainty === 'history') return statusLabel('history');
  return '';
}

function medicationText(item) {
  const head = [clean(item.substance) || clean(item.text), clean(item.strength)].filter(Boolean).join(' ');
  const text = [head, clean(item.scheduleRaw)].filter(Boolean).join(', ');
  switch (item.status) {
    case 'changed':
      return item.change ? `${text} (${t('copy.changedFromTo', { from: item.change.from, to: item.change.to })})` : `${text} (${t('copy.changed')})`;
    case 'stopped':
    case 'paused':
    case 'temporary':
    case 'new':
      return `${text} (${statusLabel(item.status)})`;
    default:
      return text;
  }
}

/**
 * The text a doctor pastes into another app. Placeholder format until that app's format is known.
 * With {label: false} the "Allergy:" / "Follow-up:" / "Note:" prefix is left out (for use under a heading).
 */
export function formatItemText(kind, item, { label = true } = {}) {
  switch (kind) {
    case 'medication':
      return medicationText(item);
    case 'diagnosis': {
      const suffix = diagnosisSuffix(item);
      return suffix ? `${clean(item.text)} (${suffix})` : clean(item.text);
    }
    case 'allergy':
      return label ? t('copy.allergy', { text: clean(item.text) }) : clean(item.text);
    case 'followup':
      return label ? t('copy.followup', { text: clean(item.text) }) : clean(item.text);
    default:
      return label ? t('copy.note', { text: clean(item.text) }) : clean(item.text);
  }
}

/** All items of one section, one per line, in the item copy format. */
export function formatSectionText(kind, items) {
  return items.map((item) => formatItemText(kind, item)).join('\n');
}

const REPORT_SECTIONS = [
  ['sec.diagnoses', 'diagnosis', 'diagnoses'],
  ['sec.medications', 'medication', 'medications'],
  ['sec.allergies', 'allergy', 'allergies'],
  ['sec.followups', 'followup', 'followups'],
  ['sec.freetext', 'freetext', 'freetext'],
];

/**
 * The whole report for one patient: header, headed sections with bullets (ticked items only) and the
 * "Please check" notes. Empty when nothing is ticked. The header carries the patient's name and birth
 * date on purpose, so a pasted report is never anonymous.
 */
export function formatReportText(patient, selectedIds, flags = []) {
  const selected = new Set(selectedIds);
  const blocks = [];
  for (const [titleKey, kind, key] of REPORT_SECTIONS) {
    const lines = (patient[key] ?? [])
      .filter((item) => selected.has(item.id))
      .map((item) => `- ${formatItemText(kind, item, { label: false })}`);
    if (lines.length > 0) blocks.push(`${t(titleKey)}\n${lines.join('\n')}`);
  }
  if (blocks.length === 0) return '';
  const header = [clean(patient.name), patient.dob ? t('copy.born', { dob: patient.dob }) : ''].filter(Boolean).join(', ');
  const notes = flags.length > 0 ? [`${t('copy.check')}\n${flags.map((f) => `- ${flagMessage(f)}`).join('\n')}`] : [];
  return [header, ...blocks, ...notes].join('\n\n');
}

/** Ids pre-ticked for a patient: everything the model was reasonably sure about. */
export function initialSelection(patient) {
  return CATEGORIES.flatMap((key) =>
    (patient[key] ?? [])
      .filter((i) => i.confidence >= LOW_CONFIDENCE && i.reconcile?.role !== 'superseded' && i.reconcile?.defaultTicked !== false)
      .map((i) => i.id));
}

/**
 * What leaves the phone: only the items the doctor ticked, per patient,
 * plus the safety flags (tagged with the patient id).
 */
export function confirmedPayload(patients, selected, flagsByPatient) {
  const confirmedIds = {};
  const out = patients.map((patient) => {
    const ids = new Set(selected[patient.id] ?? []);
    const copy = { ...patient };
    for (const key of CATEGORIES) copy[key] = (patient[key] ?? []).filter((i) => ids.has(i.id));
    confirmedIds[patient.id] = CATEGORIES.flatMap((key) => copy[key].map((i) => i.id));
    return copy;
  });
  const flags = patients.flatMap((p) => (flagsByPatient[p.id] ?? []).map((f) => ({ ...f, patientId: p.id })));
  return { patients: out, confirmedIds, flags };
}

const KIND_BY_CATEGORY = {
  diagnoses: 'diagnosis',
  medications: 'medication',
  allergies: 'allergy',
  followups: 'followup',
  freetext: 'freetext',
};
const LABEL_MAX = 40;
const TEXT_MAX = 2000;

function chipLabel(item) {
  const base = clean(item.substance) || clean(item.text);
  return base.length > LABEL_MAX ? `${base.slice(0, LABEL_MAX - 1)}…` : base;
}

/** Items for the custom keyboard: selected only, no patient identifiers. */
export function toKeyboardItems(patient, selectedIds) {
  const selected = new Set(selectedIds);
  return CATEGORIES.flatMap((key) =>
    (patient[key] ?? [])
      .filter((item) => selected.has(item.id))
      .map((item) => ({
        id: item.id,
        kind: KIND_BY_CATEGORY[key],
        label: chipLabel(item),
        text: formatItemText(KIND_BY_CATEGORY[key], item).slice(0, TEXT_MAX),
      })));
}
