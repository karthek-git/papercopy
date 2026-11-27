// Which scanned page belongs to which patient. Used to warn when a scan mixes patients.

const LISTS = ['diagnoses', 'medications', 'allergies', 'followups', 'freetext'];
const validPage = (n) => Number.isInteger(n) && n >= 1;

function weights(patient) {
  const perPage = new Map();
  const add = (page) => {
    if (validPage(page)) perPage.set(page, (perPage.get(page) ?? 0) + 1);
  };
  for (const doc of patient.documents ?? []) add(doc.page);
  for (const key of LISTS) for (const item of patient[key] ?? []) add(item.source?.page);
  return perPage;
}

const itemCount = (patient) => LISTS.reduce((sum, key) => sum + (patient[key] ?? []).length, 0);

/**
 * @returns {{
 *   mainPatientId: string|null,
 *   patientPages: Record<string, number[]>,
 *   pageOwner: Record<number, string>,
 *   otherPages: number[],
 *   unassignedPages: number[],
 * }}
 * The main patient is the one who owns the most pages (ties: more items, then the earlier page).
 * A page is owned by the patient with the most entries on it (ties: the patient with more entries overall).
 */
export function analyzePages(patients, pageCount = 0) {
  const byPatient = patients.map((p) => ({ id: p.id, perPage: weights(p), items: itemCount(p) }));
  const total = (w) => [...w.perPage.values()].reduce((a, b) => a + b, 0);

  const pageOwner = {};
  const allPages = new Set(byPatient.flatMap((w) => [...w.perPage.keys()]));
  for (const page of allPages) {
    const claimants = byPatient.filter((w) => w.perPage.has(page));
    claimants.sort((a, b) => (b.perPage.get(page) - a.perPage.get(page)) || (total(b) - total(a)) || String(a.id).localeCompare(String(b.id)));
    pageOwner[page] = claimants[0].id;
  }

  const patientPages = {};
  for (const w of byPatient) {
    const pages = Object.entries(pageOwner).filter(([, id]) => id === w.id).map(([page]) => Number(page)).sort((a, b) => a - b);
    if (pages.length > 0) patientPages[w.id] = pages;
  }

  const ranked = byPatient
    .filter((w) => patientPages[w.id])
    .sort((a, b) => (patientPages[b.id].length - patientPages[a.id].length) || (b.items - a.items) || (patientPages[a.id][0] - patientPages[b.id][0]));
  const mainPatientId = ranked[0]?.id ?? null;

  const otherPages = Object.entries(pageOwner)
    .filter(([, id]) => id !== mainPatientId)
    .map(([page]) => Number(page))
    .sort((a, b) => a - b);
  const unassignedPages = Array.from({ length: Math.max(0, pageCount) }, (_, i) => i + 1).filter((p) => !(p in pageOwner));

  return { mainPatientId, patientPages, pageOwner, otherPages, unassignedPages };
}

/** Drops items and documents on excluded pages. A patient left with nothing because of that is dropped. */
export function filterExcludedPages(patients, excluded) {
  if (excluded.size === 0) return patients;
  const out = [];
  for (const patient of patients) {
    let removed = 0;
    const copy = { ...patient };
    copy.documents = (patient.documents ?? []).filter((d) => {
      const drop = excluded.has(d.page);
      if (drop) removed += 1;
      return !drop;
    });
    for (const key of LISTS) {
      copy[key] = (patient[key] ?? []).filter((item) => {
        const drop = excluded.has(item.source?.page);
        if (drop) removed += 1;
        return !drop;
      });
    }
    if (removed > 0 && itemCount(copy) === 0) continue;
    out.push(copy);
  }
  return out;
}
