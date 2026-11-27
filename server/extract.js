import { validateExtraction } from '../shared/schema.js';
import { groupPatients, parseSchedule } from '../shared/rules.js';
import { httpError } from './errors.js';

const PAGE_LISTS = ['diagnoses', 'medications', 'allergies', 'followups', 'freetext'];

function shiftPages(patient, offset) {
  if (!offset) return patient;
  const shifted = { ...patient, documents: patient.documents.map((d) => ({ ...d, page: (d.page ?? 0) + offset })) };
  for (const key of PAGE_LISTS) {
    shifted[key] = patient[key].map((item) => ({ ...item, source: { ...item.source, page: item.source.page + offset } }));
  }
  return shifted;
}

/** pageOffset makes page numbers global when the pages are sent in several batches. */
export async function extractDocuments(images, provider, { pageOffset = 0 } = {}) {
  const raw = await provider.extract(images);
  const checked = validateExtraction(raw);
  if (!checked.ok) throw httpError(422, `Extraction did not match the schema: ${checked.error}`);
  const patients = groupPatients(checked.value.patients).map((p, i) => shiftPages({
    ...p,
    id: `p${i + 1}`,
    medications: p.medications.map((m) => ({ ...m, schedule: parseSchedule(m.scheduleRaw) })),
  }, pageOffset));
  return { patients, provider: provider.name };
}
