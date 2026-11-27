// Deterministic rules layer: no AI, no Node-only APIs. Runs on server and in the browser.

const FRACTIONS = { '½': 0.5, '¼': 0.25, '¾': 0.75 };
const SEQUENCE = /[\d.,/½¼¾]+(?:\s*[-–—]\s*[\d.,/½¼¾]+)+/;

function parseDose(token) {
  if (token in FRACTIONS) return FRACTIONS[token];
  if (/^\d+\/\d+$/.test(token)) {
    const [a, b] = token.split('/').map(Number);
    return b === 0 ? null : a / b;
  }
  if (/^\d+(?:[.,]\d+)?$/.test(token)) return Number(token.replace(',', '.'));
  return null;
}

/** "1-0-1-0" -> {morning, noon, evening, night}; null when it is not a plausible schedule. */
export function parseSchedule(raw) {
  if (typeof raw !== 'string') return null;
  const match = raw.match(SEQUENCE);
  if (!match) return null;
  const parts = match[0].split(/\s*[-–—]\s*/);
  if (parts.length !== 3 && parts.length !== 4) return null;
  const doses = parts.map(parseDose);
  if (doses.some((d) => d === null || !Number.isFinite(d) || d > 10)) return null;
  const [morning, noon, evening, night = 0] = doses;
  return { morning, noon, evening, night };
}

const MED_STATUS_RULES = [
  ['stopped', /abgesetzt|\bstop+\b/i],
  ['paused', /pausiert|\bpause\b/i],
  ['temporary', /befristet|tempor[äa]r/i],
  ['changed', /dosis\s+(reduziert|erhöht|geändert|angepasst)|geändert|erhöht|reduziert|->|→/i],
  ['new', /\bneu\b/i],
  ['unchanged', /unverändert/i],
];

export function normalizeMedStatus(word) {
  if (typeof word !== 'string') return null;
  for (const [status, re] of MED_STATUS_RULES) if (re.test(word)) return status;
  return null;
}

const CERTAINTY_RULES = [
  ['suspected', /\bv\.\s?a\.|verdacht/i],
  ['history', /\bz\.\s?n\.|zustand nach/i],
  ['excluded', /ausschluss|ausgeschlossen/i],
];

export function normalizeCertainty(word) {
  if (typeof word !== 'string') return null;
  for (const [certainty, re] of CERTAINTY_RULES) if (re.test(word)) return certainty;
  return null;
}

const LIST_KEYS = ['documents', 'diagnoses', 'medications', 'allergies', 'followups', 'freetext'];

function nameKey(name) {
  return String(name ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(' ');
}

function mergeInto(target, source) {
  for (const key of LIST_KEYS) {
    const taken = new Set((target[key] ?? []).map((item) => item.id).filter(Boolean));
    for (const item of source[key] ?? []) {
      let next = item;
      if (item.id !== undefined && taken.has(item.id)) {
        let n = 2;
        while (taken.has(`${item.id}-${n}`)) n += 1;
        next = { ...item, id: `${item.id}-${n}` };
      }
      if (next.id !== undefined) taken.add(next.id);
      (target[key] ??= []).push(next);
    }
  }
  if (!target.dob && source.dob) target.dob = source.dob;
}

function clonePatient(p) {
  const copy = { ...p };
  for (const key of LIST_KEYS) copy[key] = [...(p[key] ?? [])];
  return copy;
}

/** Merge only when normalized name AND birth date match; never guess between two candidates. */
export function groupPatients(patients) {
  const groups = [];
  const byKey = new Map();
  const undated = [];

  for (const p of patients) {
    if (p.dob) {
      const key = `${nameKey(p.name)}|${p.dob}`;
      if (byKey.has(key)) mergeInto(byKey.get(key), p);
      else {
        const g = clonePatient(p);
        byKey.set(key, g);
        groups.push(g);
      }
    } else {
      undated.push(p);
    }
  }

  for (const p of undated) {
    const key = nameKey(p.name);
    const candidates = groups.filter((g) => nameKey(g.name) === key);
    if (candidates.length === 1) mergeInto(candidates[0], p);
    else groups.push(clonePatient(p));
  }
  return groups;
}
