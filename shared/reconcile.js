// Cross-document reconciliation (medications, diagnoses, follow-ups). Pure code, no AI.
//
// A patient's stack can contain several lists written at different times (an old stay, a fax, an ER
// form, the latest discharge letter, a printed plan that may be outdated). This groups entries that
// mean the same thing, picks the current one, and marks the others as superseded (item.reconcile).
// Nothing is ever deleted: superseded entries stay available, unticked.
import { parseSchedule } from './rules.js';
import { plain } from './text.js';
import { allergenKey, allergenLabel, isNoKnownAllergy } from './allergies.js';

// ---------- shared helpers ----------

const norm = (s) => (s == null ? null : String(s).toLowerCase().replace(/\s+/g, '').replace(/,/g, '.').replace(/[–—]/g, '-'));

/** 2 = discharge letter or doctor's report, 1 = plan / ER form / fax / other, 0 = unknown document. */
export function docTier(type) {
  const t = String(type ?? '').toLowerCase().trim();
  if (!t) return 0;
  if (/notfall|notaufnahme|emergency|\ber[- ]?form/.test(t)) return 1;
  if (/medikationsplan|medication plan|\bplan\b/.test(t)) return 1;
  if (/entlass|discharge|arztbrief|bericht|brief|report|befund|letter/.test(t)) return 2;
  return 1;
}

function docOf(patient, item) {
  const docs = (patient.documents ?? []).filter((d) => Number.isInteger(d.page));
  const page = item.source?.page;
  return docs.find((d) => d.page === page)
    ?? docs.filter((d) => d.page < page).sort((a, b) => b.page - a.page)[0]
    ?? null;
}

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const showDate = (iso) => (ISO.test(iso ?? '') ? iso.replace(ISO, '$3.$2.$1') : (iso ?? ''));

function docLabel(doc) {
  if (!doc) return 'unknown document';
  return [showDate(doc.date), doc.type].filter(Boolean).join(' ') || 'unknown document';
}

function rankOf(patient, item) {
  const doc = docOf(patient, item);
  return { doc, tier: docTier(doc?.type), date: doc?.date ?? '', page: item.source?.page ?? 0 };
}

const byRank = (a, b) => (b.rank.tier - a.rank.tier) || b.rank.date.localeCompare(a.rank.date) || (b.rank.page - a.rank.page);

/**
 * Groups a list by keyOf(item). In each group the best-ranked entry is current, the others superseded;
 * a superseded entry from a later-dated or same-dated document that differs is reported as a conflict
 * on the current entry. Groups of one are left untouched. Returns Map<itemId, annotation>.
 */
function reconcileGroups(patient, listKey, { keyOf, differs, summary }) {
  const groups = new Map();
  for (const item of patient[listKey] ?? []) {
    const key = keyOf(item);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ item, rank: rankOf(patient, item) });
  }
  const annotation = new Map();
  for (const [key, entries] of groups) {
    if (entries.length < 2) continue;
    const [current, ...others] = [...entries].sort(byRank);
    const conflicts = [];
    for (const other of others) {
      annotation.set(other.item.id, {
        role: 'superseded',
        key,
        supersededBy: current.item.id,
        docLabel: docLabel(other.rank.doc),
        sameDocument: docLabel(other.rank.doc) === docLabel(current.rank.doc),
      });
      const later = other.rank.date !== '' && current.rank.date !== '' && other.rank.date > current.rank.date;
      const sameDay = other.rank.tier === current.rank.tier && other.rank.date !== '' && other.rank.date === current.rank.date;
      if ((later || sameDay) && differs(current.item, other.item)) {
        conflicts.push({
          otherId: other.item.id,
          otherDoc: docLabel(other.rank.doc),
          currentDoc: docLabel(current.rank.doc),
          otherSummary: summary(other.item),
          currentSummary: summary(current.item),
        });
      }
    }
    annotation.set(current.item.id, { role: 'current', key, docLabel: docLabel(current.rank.doc), alsoIn: others.length, conflicts });
  }
  return annotation;
}

const apply = (items, annotation) => (items ?? []).map((item) => (annotation.has(item.id) ? { ...item, reconcile: annotation.get(item.id) } : item));

// ---------- medications ----------

// Brand names that appear in the sample documents. Only exact matches are ever merged: an unknown
// brand name simply stays a separate (duplicate) entry, which is the safe direction.
const ALIASES = {
  xarelto: 'rivaroxaban',
  eliquis: 'apixaban',
  entresto: 'sacubitril/valsartan',
  concor: 'bisoprolol',
  jardiance: 'empagliflozin',
  pantozol: 'pantoprazol',
  lasix: 'furosemid',
  cordarex: 'amiodaron',
  marcumar: 'phenprocoumon',
};

export function normalizeSubstance(name) {
  if (typeof name !== 'string') return null;
  const base = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\d+(?:[.,]\d+)?\s*(?:mg|µg|mcg|ug|g|ml|ie|iu)\b.*$/, '') // a dose that slipped into the name
    .replace(/\s+/g, '')
    .trim();
  if (!base) return null;
  return ALIASES[base] ?? base;
}

function medDiffers(a, b) {
  const sa = norm(a.strength);
  const sb = norm(b.strength);
  if (sa && sb && sa !== sb) return true;
  const pa = parseSchedule(a.scheduleRaw);
  const pb = parseSchedule(b.scheduleRaw);
  if (pa && pb) {
    if (['morning', 'noon', 'evening', 'night'].some((k) => pa[k] !== pb[k])) return true;
  } else if (norm(a.scheduleRaw) && norm(b.scheduleRaw) && norm(a.scheduleRaw) !== norm(b.scheduleRaw)) {
    return true;
  }
  return (a.status === 'stopped') !== (b.status === 'stopped');
}

const medSummary = (m) => {
  const parts = [m.strength, m.scheduleRaw].filter(Boolean).join(' ');
  return `${parts}${m.status === 'stopped' ? ' (stopped)' : ''}`.trim() || 'listed';
};

function reconcileMedications(patient) {
  const annotation = reconcileGroups(patient, 'medications', {
    keyOf: (m) => normalizeSubstance(m.substance),
    differs: medDiffers,
    summary: medSummary,
  });

  // Secondary documents (plans, ER forms, faxes) dated before the latest discharge letter / report that
  // lists medications are older than the current medication list, even when they are the only entry.
  const authoritative = (patient.medications ?? [])
    .map((item) => rankOf(patient, item))
    .filter((rank) => rank.tier === 2 && rank.date !== '')
    .sort((x, y) => y.date.localeCompare(x.date))[0];
  if (authoritative) {
    for (const item of patient.medications ?? []) {
      if (!normalizeSubstance(item.substance)) continue;
      const rank = rankOf(patient, item);
      const existing = annotation.get(item.id);
      if (rank.tier < 2 && rank.date !== '' && rank.date < authoritative.date && existing?.role !== 'superseded') {
        annotation.set(item.id, {
          ...(existing ?? { key: normalizeSubstance(item.substance) }),
          role: 'superseded',
          supersededBy: null,
          docLabel: docLabel(rank.doc),
          reason: `older than the ${docLabel(authoritative.doc)}`,
          reasonCode: 'olderThan',
          reasonParams: { doc: docLabel(authoritative.doc) },
        });
      }
    }
  }
  return annotation;
}

// ---------- diagnoses ----------

// Ordered: specific rules before general ones, so overlapping words land in the right group
// (acute kidney injury before chronic kidney disease, cardioversion before atrial fibrillation, ...).
// Conditions not in this table are only merged when their wording is identical. Extend as needed.
const CONDITION_RULES = [
  ['nstemi', /nstemi/],
  ['cardioversion', /kardioversion/],
  ['myocardial-injury', /myokardsch(?:a|ae)digung/],
  ['colon-cancer', /kolonkarzinom|kolorektale?s? karzinom|adenokarzinom des colon|tumor des colon|colon ascendens|coloncarcinom/],
  ['acute-kidney-injury', /akutes nierenversagen|\baki\b|\bakin\b|akute nierenschadigung/],
  ['chronic-kidney-disease', /niereninsuff|\bckd\b|chronische niere/],
  ['hyperkalemia', /hyperkali/],
  ['hypokalemia', /hypokali/],
  ['heart-failure', /herzinsuffizienz|hfref|hfpef|\bhf\b|lv-funktion|ejektionsfraktion|kardiale dekompensation|herzdekompensation/],
  ['atrial-fibrillation', /vorhofflimmern|\bvhf\b|\bafib\b/],
  ['coronary-artery-disease', /koronare herzkrankheit|\bkhk\b|koronare \d-gefass|\d-gefasserkrankung|koronarsklerose/],
  ['diabetes-type-1', /diabetes.*typ ?1\b|\bdm ?(?:typ ?)?1\b|typ-1-diabetes/],
  ['diabetes-type-2', /diabetes.*typ ?2\b|\bdm ?(?:typ ?)?2\b|typ-2-diabetes/],
  ['pulmonary-hypertension', /pulmonale hypertonie|pulmonale hypertension/],
  ['hypertension', /hypertonie|bluthochdruck/],
  ['hypothyroidism', /hypothyreose/],
  ['depression', /depressive|depression/],
  ['tia', /\btia\b/],
  ['iron-deficiency-anemia', /eisenmangelanamie|eisenmangelanaemie/],
  ['copd', /\bcopd\b/],
  ['tur-p', /\btur-?p\b/],
];

/** A key naming the condition, or the exact (normalised) wording for conditions not in the table. */
export function conditionKey(text) {
  const n = plain(text);
  if (!n) return null;
  for (const [key, re] of CONDITION_RULES) if (re.test(n)) return key;
  const exact = n.replace(/\([^)]*\)/g, ' ').replace(/[.,;:!]+$/g, '').replace(/\s+/g, ' ').trim();
  return exact ? `text:${exact}` : null;
}

const dxDiffers = (a, b) => a.certainty !== b.certainty || a.status !== b.status;
const dxSummary = (d) => `${d.certainty}, ${d.status}`;

function reconcileDiagnoses(patient) {
  return reconcileGroups(patient, 'diagnoses', { keyOf: (d) => conditionKey(d.text), differs: dxDiffers, summary: dxSummary });
}

// ---------- follow-ups ----------

const TOPIC_RULES = [
  ['creatinine-potassium', (n) => /kreatinin|\bkrea\b/.test(n) && /kalium/.test(n)],
  ['daily-weight', (n) => /gewichtskontrolle/.test(n)],
  ['echo', (n) => /echokardiograph|\becho\b/.test(n)],
  ['icd', (n) => /\bicd\b/.test(n)],
  ['cardioversion', (n) => /kardioversion/.test(n)],
  ['amiodarone-monitoring', (n) => /\btsh\b|\bft4\b/.test(n)],
];

/** The recognisable follow-up tasks in a line (sorted). Empty for text we do not recognise. */
export function followupTopics(text) {
  const n = plain(text);
  return TOPIC_RULES.filter(([, test]) => test(n)).map(([topic]) => topic).sort();
}

const isoDate = (y, m, d) => `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

function addToIso(baseIso, amount, unit) {
  const m = ISO.exec(baseIso ?? '');
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (unit === 'month') {
    const index = mo - 1 + amount;
    const year = y + Math.floor(index / 12);
    const month = (index % 12) + 1;
    return isoDate(year, month, Math.min(d, daysInMonth(year, month)));
  }
  const date = new Date(Date.UTC(y, mo - 1, d + (unit === 'week' ? amount * 7 : amount)));
  return isoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/**
 * When a follow-up falls due, as an ISO date, or null when unknown. An explicit date, a month/year
 * ("11/2026" = end of that month) or an interval ("in 6 Wochen", range = upper end) counted from the
 * document date. Conditional lines ("bei ...", "falls ...") have no due date.
 */
export function dueDate(text, baseIso) {
  const n = plain(text);
  if (/\b(?:bei|falls|wenn|sofern)\b/.test(n)) return null;
  // A line may list several dates (a cycle plan): it falls due at the latest of them.
  const dates = [];
  for (const m of n.matchAll(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/g)) dates.push(isoDate(Number(m[3]), Number(m[2]), Number(m[1])));
  for (const m of n.matchAll(/\b(\d{1,2})\/(\d{4})\b/g)) {
    const [month, year] = [Number(m[1]), Number(m[2])];
    if (month >= 1 && month <= 12) dates.push(isoDate(year, month, daysInMonth(year, month)));
  }
  if (dates.length > 0) return dates.sort().at(-1);
  const interval = /\b(?:in|nach) (\d+)(?:\s*[-–]\s*(\d+))? (tag|tage|tagen|woche|wochen|monat|monate|monaten)\b/.exec(n);
  if (interval && baseIso) {
    const amount = Number(interval[2] ?? interval[1]);
    const unit = interval[3].startsWith('tag') ? 'day' : interval[3].startsWith('woche') ? 'week' : 'month';
    return addToIso(baseIso, amount, unit);
  }
  return null;
}

function reconcileFollowups(patient) {
  const ranked = (patient.followups ?? []).map((item) => ({ item, rank: rankOf(patient, item), topics: followupTopics(item.text) }));
  const latest = ranked.filter((r) => r.rank.tier === 2 && r.rank.date !== '').sort((a, b) => b.rank.date.localeCompare(a.rank.date))[0];
  const annotation = new Map();
  if (!latest) return annotation;
  const latestLabel = docLabel(latest.rank.doc);

  for (const r of ranked) {
    const own = r.rank;
    if (own.date === '' || own.date >= latest.rank.date) continue; // in the latest document, or undated
    let reason = null;
    let reasonCode = null;
    let reasonParams = {};
    if (r.topics.length > 0) {
      const newer = new Set(ranked.filter((x) => x.rank.tier === 2 && x.rank.date > own.date).flatMap((x) => x.topics));
      if (r.topics.every((t) => newer.has(t))) { reason = `covered by the ${latestLabel}`; reasonCode = 'coveredBy'; reasonParams = { doc: latestLabel }; }
    }
    if (!reason) {
      const due = dueDate(r.item.text, own.date);
      if (due && due < latest.rank.date) { reason = `due ${showDate(due)}, before the ${latestLabel}`; reasonCode = 'dueBefore'; reasonParams = { due: showDate(due), doc: latestLabel }; }
    }
    if (!reason && own.tier < 2) { reason = `older than the ${latestLabel}`; reasonCode = 'olderThan'; reasonParams = { doc: latestLabel }; }
    if (reason) {
      annotation.set(r.item.id, {
        role: 'superseded',
        key: r.topics.join('+') || 'text',
        supersededBy: null,
        docLabel: docLabel(own.doc),
        reason,
        reasonCode,
        reasonParams,
      });
    }
  }
  return annotation;
}

// ---------- allergies ----------

// Safety first: an allergy is never aged out, and a "keine bekannt" statement never cancels a documented
// allergy. Same allergen in several documents -> grouped (newest authoritative entry is current).
function reconcileAllergies(patient) {
  const items = patient.allergies ?? [];
  const annotation = reconcileGroups(patient, 'allergies', {
    keyOf: (a) => (isNoKnownAllergy(a.text) ? 'no-known-allergy' : allergenKey(a.text)),
    differs: () => false,
    summary: () => '',
  });

  const positives = items.filter((a) => !isNoKnownAllergy(a.text) && allergenKey(a.text));
  if (positives.length === 0) return annotation;
  const positiveRanks = positives.map((a) => ({ a, rank: rankOf(patient, a) }));

  for (const negative of items.filter((a) => isNoKnownAllergy(a.text))) {
    const existing = annotation.get(negative.id);
    if (existing?.role === 'superseded') continue; // an older repeat of the statement
    const rank = rankOf(patient, negative);
    const base = existing ?? { role: 'current', key: 'no-known-allergy', docLabel: docLabel(rank.doc), alsoIn: 0, conflicts: [] };
    const olderOrUnknown = positiveRanks.filter((p) => p.rank.date === '' || rank.date === '' || p.rank.date <= rank.date);
    if (olderOrUnknown.length > 0) {
      const labels = new Map();
      for (const { a } of olderOrUnknown) {
        const key = allergenKey(a.text);
        if (!labels.has(key) || annotation.get(a.id)?.role !== 'superseded') labels.set(key, allergenLabel(a.text));
      }
      annotation.set(negative.id, { ...base, defaultTicked: false, contradicts: [...labels.values()] });
    } else {
      annotation.set(negative.id, {
        ...base,
        role: 'superseded',
        supersededBy: null,
        sameDocument: false,
        reason: 'an allergy was documented later',
        reasonCode: 'allergyLater',
        reasonParams: {},
      });
    }
  }
  return annotation;
}

// ---------- entry points ----------

/**
 * Annotates medications, diagnoses and follow-ups (field `reconcile` on each item) and returns a new
 * patient. Entries without a usable key, and things listed only once, are left untouched.
 */
export function reconcilePatient(patient) {
  return {
    ...patient,
    medications: apply(patient.medications, reconcileMedications(patient)),
    diagnoses: apply(patient.diagnoses, reconcileDiagnoses(patient)),
    followups: apply(patient.followups, reconcileFollowups(patient)),
    allergies: apply(patient.allergies, reconcileAllergies(patient)),
  };
}

export const reconcilePatients = (patients) => patients.map(reconcilePatient);
