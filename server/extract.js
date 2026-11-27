import { validateExtraction } from '../shared/schema.js';
import { groupPatients, parseSchedule } from '../shared/rules.js';
import { httpError } from './errors.js';

export async function extractDocuments(images, provider) {
  const raw = await provider.extract(images);
  const checked = validateExtraction(raw);
  if (!checked.ok) throw httpError(422, `Extraction did not match the schema: ${checked.error}`);
  const patients = groupPatients(checked.value.patients).map((p, i) => ({
    ...p,
    id: `p${i + 1}`,
    medications: p.medications.map((m) => ({ ...m, schedule: parseSchedule(m.scheduleRaw) })),
  }));
  return { patients, provider: provider.name };
}
