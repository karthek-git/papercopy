import { allergenLabel, isNoKnownAllergy } from './allergies.js';
import { docName, hasText, statusLabel, t } from './i18n.js';

// Safety flags: "please check" prompts only. Never treatment advice.

const NSAIDS = /ibuprofen|diclofenac|naproxen/i;
const ANTICOAGULANTS = /apixaban|rivaroxaban|edoxaban|dabigatran|phenprocoumon/i;

const active = (m) => m.status !== 'stopped' && m.reconcile?.role !== 'superseded';
const named = (m, re) => re.test(m.substance ?? '');

// Reconcile summaries are built from English words ("listed", "(stopped)", "confirmed, active"); show them in the current language.
function summaryText(summary) {
  const text = String(summary ?? '');
  if (text === 'listed') return t('summary.listed');
  const pair = text.match(/^(\w+), (\w+)$/);
  if (pair && hasText(`status.${pair[1]}`) && hasText(`status.${pair[2]}`)) return `${statusLabel(pair[1])}, ${statusLabel(pair[2])}`;
  return text.replace('(stopped)', `(${statusLabel('stopped')})`);
}

/** A flag's text in the current language. Older flags without a code keep their stored message. */
export function flagMessage(flag) {
  if (!flag?.code) return flag?.message ?? '';
  const params = { ...flag.params };
  if (flag.code === 'conflict') {
    params.otherDoc = docName(params.otherDoc);
    params.currentDoc = docName(params.currentDoc);
    params.otherSummary = summaryText(params.otherSummary);
    params.currentSummary = summaryText(params.currentSummary);
  }
  return t(`flag.${flag.code}`, params);
}

const makeFlag = (id, code, params, itemIds) => {
  const flag = { id, severity: 'check', code, params, itemIds };
  return { ...flag, message: flagMessage(flag) };
};

/** @returns {{id: string, severity: 'check', code: string, params: object, message: string, itemIds: string[]}[]} */
export function safetyFlags(patient) {
  const flags = [];
  const meds = patient.medications ?? [];

  const allergies = patient.allergies ?? [];
  const negative = allergies.filter((a) => isNoKnownAllergy(a.text) && a.reconcile?.role !== 'superseded');
  const positive = allergies.filter((a) => !isNoKnownAllergy(a.text));
  if (negative.length > 0 && positive.length > 0) {
    // Name each allergen once (the current entry of each group), not every wording of it.
    const shown = positive.filter((a) => a.reconcile?.role !== 'superseded');
    const listed = shown.length > 0 ? shown : positive;
    const names = [...new Set(listed.map((a) => allergenLabel(a.text)))];
    flags.push(makeFlag(
      'allergy-conflict',
      'allergyConflict',
      { names: names.join(', '), negative: negative[0].text },
      [...listed, ...negative].map((a) => a.id),
    ));
  }

  const ramipril = meds.filter((m) => named(m, /ramipril/i) && active(m));
  const sacubitril = meds.filter((m) => named(m, /sacubitril/i) && active(m));
  if (ramipril.length > 0 && sacubitril.length > 0) {
    flags.push(makeFlag('ramipril-sacubitril', 'ramiprilSacubitril', {}, [...ramipril, ...sacubitril].map((m) => m.id)));
  }

  const nsaids = meds.filter((m) => named(m, NSAIDS) && active(m));
  const anticoagulants = meds.filter((m) => named(m, ANTICOAGULANTS) && active(m));
  if (nsaids.length > 0 && anticoagulants.length > 0) {
    flags.push(makeFlag('nsaid-anticoagulant', 'nsaidAnticoagulant', {}, [...anticoagulants, ...nsaids].map((m) => m.id)));
  }

  const conflictSources = [
    ['medication-conflict', meds, (m) => m.substance],
    ['diagnosis-conflict', patient.diagnoses ?? [], (d) => String(d.text ?? '').slice(0, 60)],
  ];
  for (const [idPrefix, items, label] of conflictSources) {
    for (const item of items) {
      for (const c of item.reconcile?.conflicts ?? []) {
        flags.push(makeFlag(
          `${idPrefix}-${item.id}`,
          'conflict',
          { label: label(item), otherDoc: c.otherDoc, otherSummary: c.otherSummary, currentDoc: c.currentDoc, currentSummary: c.currentSummary },
          [item.id, c.otherId],
        ));
      }
    }
  }

  const lists = ['diagnoses', 'medications', 'allergies', 'followups', 'freetext'];
  if (lists.every((key) => (patient[key] ?? []).length === 0)) {
    flags.push(makeFlag('nothing-extracted', 'nothingExtracted', { name: patient.name }, []));
  }
  return flags;
}
