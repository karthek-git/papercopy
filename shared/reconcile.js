// Cross-document reconciliation for medications. Pure code, no AI.
//
// A patient's stack can contain several lists written at different times (an old stay, a fax, an ER
// form, the latest discharge letter, a printed plan that may be outdated). This groups entries for the
// same medicine, picks the current one, and marks the others as superseded. Nothing is deleted.
import { parseSchedule } from './rules.js';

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
function docLabel(doc) {
  if (!doc) return 'unknown document';
  const date = ISO.test(doc.date ?? '') ? doc.date.replace(ISO, '$3.$2.$1') : (doc.date ?? '');
  return [date, doc.type].filter(Boolean).join(' ') || 'unknown document';
}

const norm = (s) => (s == null ? null : String(s).toLowerCase().replace(/\s+/g, '').replace(/,/g, '.').replace(/[–—]/g, '-'));

function differs(a, b) {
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

const summary = (m) => {
  const parts = [m.strength, m.scheduleRaw].filter(Boolean).join(' ');
  return `${parts}${m.status === 'stopped' ? ' (stopped)' : ''}`.trim() || 'listed';
};

function rankOf(patient, item) {
  const doc = docOf(patient, item);
  return { doc, tier: docTier(doc?.type), date: doc?.date ?? '', page: item.source?.page ?? 0 };
}

const byRank = (a, b) => (b.rank.tier - a.rank.tier) || b.rank.date.localeCompare(a.rank.date) || (b.rank.page - a.rank.page);

/**
 * Marks each medicine's entries as `current` or `superseded` (field `reconcile` on the item).
 * - The most recent entry from a discharge letter / doctor's report is current; plans, ER forms and
 *   faxes only win when no such entry exists. A later-dated plan does NOT override a discharge letter.
 * - A superseded entry from a later-dated (or same-dated) document that disagrees with the current one
 *   is reported in `current.reconcile.conflicts`, so the doctor can check it.
 * - Entries without a usable substance name, and medicines listed only once, are left untouched.
 */
export function reconcilePatient(patient) {
  const groups = new Map();
  (patient.medications ?? []).forEach((item) => {
    const key = normalizeSubstance(item.substance);
    if (!key) return;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ item, rank: rankOf(patient, item) });
  });

  const annotation = new Map();
  for (const [key, entries] of groups) {
    if (entries.length < 2) continue;
    const sorted = [...entries].sort(byRank);
    const [current, ...others] = sorted;
    const conflicts = [];
    for (const other of others) {
      annotation.set(other.item.id, {
        role: 'superseded',
        key,
        supersededBy: current.item.id,
        docLabel: docLabel(other.rank.doc),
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
        });
      }
    }
  }

  return {
    ...patient,
    medications: (patient.medications ?? []).map((item) => (annotation.has(item.id) ? { ...item, reconcile: annotation.get(item.id) } : item)),
  };
}

export const reconcilePatients = (patients) => patients.map(reconcilePatient);
