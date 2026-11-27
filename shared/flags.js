// Safety flags: "please check" prompts only. Never treatment advice.

const NO_ALLERGY = /keine\s+(bekannt|allergie)|\bnka\b|no known allerg/i;
const NSAIDS = /ibuprofen|diclofenac|naproxen/i;
const ANTICOAGULANTS = /apixaban|rivaroxaban|edoxaban|dabigatran|phenprocoumon/i;

const active = (m) => m.status !== 'stopped' && m.reconcile?.role !== 'superseded';
const named = (m, re) => re.test(m.substance ?? '');

/** @returns {{id: string, severity: 'check', message: string, itemIds: string[]}[]} */
export function safetyFlags(patient) {
  const flags = [];
  const meds = patient.medications ?? [];

  const allergies = patient.allergies ?? [];
  const negative = allergies.filter((a) => NO_ALLERGY.test(a.text));
  const positive = allergies.filter((a) => !NO_ALLERGY.test(a.text));
  if (negative.length > 0 && positive.length > 0) {
    flags.push({
      id: 'allergy-conflict',
      severity: 'check',
      message: `Documents disagree about allergies (${positive.map((a) => a.text).join(', ')} vs "${negative[0].text}"), please check.`,
      itemIds: [...positive, ...negative].map((a) => a.id),
    });
  }

  const ramipril = meds.filter((m) => named(m, /ramipril/i) && active(m));
  const sacubitril = meds.filter((m) => named(m, /sacubitril/i) && active(m));
  if (ramipril.length > 0 && sacubitril.length > 0) {
    flags.push({
      id: 'ramipril-sacubitril',
      severity: 'check',
      message: 'Ramipril and Sacubitril/Valsartan are both listed and not stopped, please check.',
      itemIds: [...ramipril, ...sacubitril].map((m) => m.id),
    });
  }

  const nsaids = meds.filter((m) => named(m, NSAIDS) && active(m));
  const anticoagulants = meds.filter((m) => named(m, ANTICOAGULANTS) && active(m));
  if (nsaids.length > 0 && anticoagulants.length > 0) {
    flags.push({
      id: 'nsaid-anticoagulant',
      severity: 'check',
      message: 'An NSAID and an anticoagulant are both listed and not stopped, please check.',
      itemIds: [...anticoagulants, ...nsaids].map((m) => m.id),
    });
  }

  const conflictSources = [
    ['medication-conflict', meds, (m) => m.substance],
    ['diagnosis-conflict', patient.diagnoses ?? [], (d) => String(d.text ?? '').slice(0, 60)],
  ];
  for (const [idPrefix, items, label] of conflictSources) {
    for (const item of items) {
      for (const c of item.reconcile?.conflicts ?? []) {
        flags.push({
          id: `${idPrefix}-${item.id}`,
          severity: 'check',
          message: `${label(item)}: the ${c.otherDoc} lists ${c.otherSummary}, but the ${c.currentDoc} says ${c.currentSummary}. The ${c.currentDoc} is shown as current, please check.`,
          itemIds: [item.id, c.otherId],
        });
      }
    }
  }

  const lists = ['diagnoses', 'medications', 'allergies', 'followups', 'freetext'];
  if (lists.every((key) => (patient[key] ?? []).length === 0)) {
    flags.push({
      id: 'nothing-extracted',
      severity: 'check',
      message: `Nothing was extracted for ${patient.name}, please check the scan.`,
      itemIds: [],
    });
  }
  return flags;
}
