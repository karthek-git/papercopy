import { parseSchedule } from './rules.js';

const CLINICAL = 'http://terminology.hl7.org/CodeSystem/condition-clinical';
const VERIFICATION = 'http://terminology.hl7.org/CodeSystem/condition-ver-status';
const ALLERGY_CLINICAL = 'http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical';
const ALLERGY_VERIFICATION = 'http://terminology.hl7.org/CodeSystem/allergyintolerance-verification';
const SOURCE_PAGE = 'urn:paper-to-pc:source-page';
const NO_ALLERGY = /keine\s+(bekannt|allergie)|\bnka\b|no known allerg/i;
const SLOTS = [['morning', 'MORN'], ['noon', 'NOON'], ['evening', 'EVE'], ['night', 'NIGHT']];

const coding = (system, code) => ({ coding: [{ system, code }] });
const pageExtension = (item) => [{ url: SOURCE_PAGE, valueInteger: item.source?.page ?? 0 }];
// crypto.randomUUID() only exists on secure pages; getRandomValues works everywhere.
function uuid() {
  const b = globalThis.crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
const urn = () => `urn:uuid:${uuid()}`;

function conditionFor(item, patientRef) {
  const verification = { confirmed: 'confirmed', suspected: 'provisional', excluded: 'refuted', history: 'confirmed' }[item.certainty];
  const resolved = item.status !== 'active' || item.certainty === 'history';
  const notes = [];
  if (item.change) notes.push({ text: `change: ${item.change.from} -> ${item.change.to}` });
  return {
    resourceType: 'Condition',
    ...(verification === 'refuted' ? {} : { clinicalStatus: coding(CLINICAL, resolved ? 'resolved' : 'active') }),
    verificationStatus: coding(VERIFICATION, verification),
    code: { text: item.text },
    subject: { reference: patientRef },
    ...(notes.length ? { note: notes } : {}),
    extension: pageExtension(item),
  };
}

function dosageFor(item) {
  const schedule = item.schedule ?? parseSchedule(item.scheduleRaw);
  if (!schedule) return item.strength ? [{ text: item.strength }] : undefined;
  const entries = SLOTS.filter(([slot]) => schedule[slot] > 0).map(([slot, when]) => ({
    text: [item.strength, slot].filter(Boolean).join(' '),
    timing: { repeat: { frequency: 1, period: 1, periodUnit: 'd', when: [when] } },
    doseAndRate: [{ doseQuantity: { value: schedule[slot], unit: 'unit' } }],
  }));
  return entries.length ? entries : undefined;
}

function medicationFor(item, patientRef) {
  const status = { stopped: 'stopped', paused: 'on-hold' }[item.status] ?? 'active';
  const parts = [`status: ${item.status}`];
  if (item.change) parts.push(`change: ${item.change.from} -> ${item.change.to}`);
  if (item.note) parts.push(item.note);
  const dosage = dosageFor(item);
  return {
    resourceType: 'MedicationStatement',
    status,
    medicationCodeableConcept: { text: item.substance },
    subject: { reference: patientRef },
    ...(dosage ? { dosage } : {}),
    note: [{ text: parts.join('; ') }],
    extension: pageExtension(item),
  };
}

function allergyFor(item, patientRef) {
  return {
    resourceType: 'AllergyIntolerance',
    clinicalStatus: coding(ALLERGY_CLINICAL, 'active'),
    verificationStatus: coding(ALLERGY_VERIFICATION, 'confirmed'),
    code: { text: item.text },
    patient: { reference: patientRef },
    extension: pageExtension(item),
  };
}

/**
 * Builds a FHIR R4 transaction Bundle from the doctor-confirmed items only.
 * Not mapped (outside the four resources in the brief): follow-ups, free text and "no known allergy" statements.
 */
export function toFhirBundle(patient, confirmedIds, meta) {
  const confirmed = new Set(confirmedIds);
  const pick = (list) => (list ?? []).filter((item) => confirmed.has(item.id));
  const patientUrl = urn();

  const entries = [{
    fullUrl: patientUrl,
    resource: {
      resourceType: 'Patient',
      name: [{ text: patient.name }],
      ...(patient.dob ? { birthDate: patient.dob } : {}),
    },
  }];
  const add = (resource) => entries.push({ fullUrl: urn(), resource });

  pick(patient.diagnoses).forEach((i) => add(conditionFor(i, patientUrl)));
  pick(patient.medications).forEach((i) => add(medicationFor(i, patientUrl)));
  pick(patient.allergies).filter((i) => !NO_ALLERGY.test(i.text)).forEach((i) => add(allergyFor(i, patientUrl)));

  const clinical = entries.slice(1);
  if (clinical.length > 0) {
    const pages = [...new Set(clinical.map((e) => e.resource.extension?.[0]?.valueInteger).filter(Boolean))].sort((a, b) => a - b);
    add({
      resourceType: 'Provenance',
      target: clinical.map((e) => ({ reference: e.fullUrl })),
      recorded: meta.confirmedAt,
      agent: [{ who: { display: 'Paper-to-PC, confirmed by the treating doctor' } }],
      entity: [{
        role: 'source',
        what: { display: meta.scanId },
        extension: [{ url: SOURCE_PAGE, valueString: pages.join(', ') }],
      }],
    });
  }

  return {
    resourceType: 'Bundle',
    type: 'transaction',
    entry: entries.map((e) => ({ ...e, request: { method: 'POST', url: e.resource.resourceType } })),
  };
}
