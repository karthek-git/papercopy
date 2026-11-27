import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toFhirBundle } from '../shared/fhir.js';

const patients = () => JSON.parse(readFileSync(new URL('../fixtures/demo-extraction.json', import.meta.url), 'utf8')).patients;
const brunnhuber = () => patients().find((p) => p.name.includes('Brunnhuber'));
const sedlmair = () => patients().find((p) => p.name.includes('Sedlmair'));
const allIds = (p) => ['diagnoses', 'medications', 'allergies', 'followups', 'freetext'].flatMap((k) => p[k].map((i) => i.id));
const META = { scanId: 'scan-1', confirmedAt: '2026-11-27T10:00:00Z' };
const of = (bundle, type) => bundle.entry.map((e) => e.resource).filter((r) => r.resourceType === type);
const code = (cc) => cc.coding[0].code;

test('bundle is a transaction with POST requests and a Patient', () => {
  const b = toFhirBundle(brunnhuber(), allIds(brunnhuber()), META);
  assert.equal(b.resourceType, 'Bundle');
  assert.equal(b.type, 'transaction');
  assert.ok(b.entry.every((e) => e.request.method === 'POST' && e.request.url === e.resource.resourceType));
  const [patient] = of(b, 'Patient');
  assert.equal(patient.name[0].text, 'Walter Brunnhuber');
  assert.equal(patient.birthDate, '1946-03-04');
});

test('suspected UTI becomes provisional and active', () => {
  const p = sedlmair();
  const b = toFhirBundle(p, ['d1'], META);
  const [c] = of(b, 'Condition');
  assert.equal(code(c.verificationStatus), 'provisional');
  assert.equal(code(c.clinicalStatus), 'active');
  assert.match(c.code.text, /Harnwegsinfekt/);
});

test('Hyperkaliämie (resolved) becomes confirmed and resolved', () => {
  const b = toFhirBundle(brunnhuber(), ['d1'], META);
  const [c] = of(b, 'Condition');
  assert.equal(code(c.verificationStatus), 'confirmed');
  assert.equal(code(c.clinicalStatus), 'resolved');
});

test('an excluded diagnosis becomes refuted', () => {
  const p = brunnhuber();
  p.diagnoses.push({ id: 'd9', text: 'Lungenembolie', certainty: 'excluded', status: 'active', change: null, source: { page: 1, bbox: null, handwritten: false }, confidence: 0.9 });
  const [c] = of(toFhirBundle(p, ['d9'], META), 'Condition');
  assert.equal(code(c.verificationStatus), 'refuted');
});

test('stopped and paused medications map to stopped and on-hold', () => {
  const [metformin] = of(toFhirBundle(brunnhuber(), ['m6'], META), 'MedicationStatement');
  assert.equal(metformin.status, 'stopped');
  const [paused] = of(toFhirBundle(sedlmair(), ['m2'], META), 'MedicationStatement');
  assert.equal(paused.status, 'on-hold');
});

test('changed Apixaban note carries old and new dose, and the schedule becomes morning and evening timings', () => {
  const [a] = of(toFhirBundle(brunnhuber(), ['m3'], META), 'MedicationStatement');
  assert.equal(a.status, 'active');
  const note = a.note.map((n) => n.text).join(' ');
  assert.match(note, /5 mg/);
  assert.match(note, /2\.5 mg/);
  assert.deepEqual(a.dosage.map((d) => d.timing.repeat.when[0]), ['MORN', 'EVE']);
});

test('unconfirmed items are excluded', () => {
  const p = brunnhuber();
  const ids = allIds(p).filter((id) => id !== 'm5');
  const b = toFhirBundle(p, ids, META);
  const names = of(b, 'MedicationStatement').map((m) => m.medicationCodeableConcept.text);
  assert.equal(names.includes('Ramipril'), false);
  assert.ok(names.includes('Apixaban'));
});

test('empty confirmedIds yields only the Patient and no Provenance', () => {
  const b = toFhirBundle(brunnhuber(), [], META);
  assert.deepEqual(b.entry.map((e) => e.resource.resourceType), ['Patient']);
});

test('Provenance lists every non-Patient resource and the scan id', () => {
  const b = toFhirBundle(brunnhuber(), allIds(brunnhuber()), META);
  const [prov] = of(b, 'Provenance');
  const clinical = b.entry.filter((e) => !['Patient', 'Provenance'].includes(e.resource.resourceType));
  assert.deepEqual(prov.target.map((t) => t.reference).sort(), clinical.map((e) => e.fullUrl).sort());
  assert.equal(prov.recorded, META.confirmedAt);
  assert.equal(prov.entity[0].what.display, 'scan-1');
});

test('every clinical resource references the patient urn', () => {
  const b = toFhirBundle(brunnhuber(), allIds(brunnhuber()), META);
  const patientUrl = b.entry.find((e) => e.resource.resourceType === 'Patient').fullUrl;
  for (const r of b.entry.map((e) => e.resource)) {
    if (['Condition', 'MedicationStatement'].includes(r.resourceType)) assert.equal(r.subject.reference, patientUrl);
    if (r.resourceType === 'AllergyIntolerance') assert.equal(r.patient.reference, patientUrl);
  }
});

test('a real allergy is written, a "keine bekannt" statement is not', () => {
  const b = toFhirBundle(brunnhuber(), ['a1', 'a2'], META);
  const allergies = of(b, 'AllergyIntolerance');
  assert.equal(allergies.length, 1);
  assert.match(allergies[0].code.text, /Kontrastmittel/);
});

test('toFhirBundle also works on an insecure page where crypto.randomUUID is missing', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  const real = original.get.call(globalThis);
  Object.defineProperty(globalThis, 'crypto', { value: { getRandomValues: real.getRandomValues.bind(real) }, configurable: true });
  try {
    const b = toFhirBundle(brunnhuber(), ['d1'], META);
    assert.match(b.entry[0].fullUrl, /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.notEqual(b.entry[0].fullUrl, b.entry[1].fullUrl);
  } finally {
    Object.defineProperty(globalThis, 'crypto', original);
  }
});
