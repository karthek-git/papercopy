import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { safetyFlags } from '../shared/flags.js';

const load = () => JSON.parse(readFileSync(new URL('../fixtures/demo-extraction.json', import.meta.url), 'utf8')).patients;
const byName = (name) => load().find((p) => p.name.includes(name));
const setStatus = (patient, substance, status) => {
  patient.medications.find((m) => m.substance === substance).status = status;
  return patient;
};
const ids = (flags) => flags.map((f) => f.id);

test('Brunnhuber: allergy conflict between ER form and discharge letter is flagged', () => {
  const flags = safetyFlags(byName('Brunnhuber'));
  const flag = flags.find((f) => f.id === 'allergy-conflict');
  assert.ok(flag, 'allergy conflict flag present');
  assert.deepEqual(flag.itemIds.sort(), ['a1', 'a2']);
});

test('Ramipril with Sacubitril/Valsartan is not flagged when Ramipril is stopped', () => {
  assert.equal(ids(safetyFlags(byName('Brunnhuber'))).includes('ramipril-sacubitril'), false);
});

test('Ramipril with Sacubitril/Valsartan is flagged when Ramipril is not stopped', () => {
  const flags = safetyFlags(setStatus(byName('Brunnhuber'), 'Ramipril', 'unchanged'));
  const flag = flags.find((f) => f.id === 'ramipril-sacubitril');
  assert.ok(flag);
  assert.deepEqual(flag.itemIds.sort(), ['m1', 'm5']);
});

test('Sedlmair: stopped Ibuprofen with Rivaroxaban gives no NSAID flag', () => {
  assert.equal(ids(safetyFlags(byName('Sedlmair'))).includes('nsaid-anticoagulant'), false);
});

test('Sedlmair: an active Ibuprofen with Rivaroxaban is flagged', () => {
  const flags = safetyFlags(setStatus(byName('Sedlmair'), 'Ibuprofen', 'unchanged'));
  const flag = flags.find((f) => f.id === 'nsaid-anticoagulant');
  assert.ok(flag);
  assert.deepEqual(flag.itemIds.sort(), ['m1', 'm3']);
});

test('a single "keine bekannt" or two real allergies do not count as a conflict', () => {
  const only = byName('Brunnhuber');
  only.allergies = only.allergies.filter((a) => a.text === 'keine bekannt');
  assert.equal(ids(safetyFlags(only)).includes('allergy-conflict'), false);
  const two = byName('Brunnhuber');
  two.allergies = [two.allergies[0], { ...two.allergies[0], id: 'a3', text: 'Penicillin' }];
  assert.equal(ids(safetyFlags(two)).includes('allergy-conflict'), false);
});

test('a patient with no medications and no allergies has no flags', () => {
  const p = byName('Sedlmair');
  p.medications = [];
  assert.deepEqual(safetyFlags(p), []);
});

test('every message says please check and none gives treatment advice', () => {
  const p = byName('Brunnhuber');
  p.medications.find((m) => m.substance === 'Ramipril').status = 'unchanged';
  p.medications.push({ id: 'm99', text: 'Ibuprofen', substance: 'Ibuprofen', status: 'unchanged', source: { page: 1, bbox: null, handwritten: false }, confidence: 0.9 });
  const flags = safetyFlags(p);
  assert.ok(flags.length >= 3);
  for (const f of flags) {
    assert.equal(f.severity, 'check');
    assert.match(f.message, /please check/i);
    assert.doesNotMatch(f.message, /should (take|stop|start)/i);
  }
});

test('a patient with nothing extracted gets the nothing-extracted flag naming the patient', () => {
  const empty = { name: 'Hildegard Wimmer', dob: '1939-02-03', documents: [], diagnoses: [], medications: [], allergies: [], followups: [], freetext: [] };
  const flags = safetyFlags(empty);
  assert.deepEqual(flags.map((f) => f.id), ['nothing-extracted']);
  assert.match(flags[0].message, /Hildegard Wimmer/);
  assert.match(flags[0].message, /please check/i);
  assert.deepEqual(flags[0].itemIds, []);
});

test('a patient with only a free-text item is not flagged as empty', () => {
  const p = byName('Sedlmair');
  p.diagnoses = []; p.medications = []; p.allergies = []; p.followups = [];
  assert.equal(ids(safetyFlags(p)).includes('nothing-extracted'), false);
});

const withReconcile = (m, reconcile) => ({ ...m, reconcile });

test('a superseded Ramipril entry does not trigger the Ramipril/Sacubitril flag, a current one still does', () => {
  const p = byName('Brunnhuber');
  const ramipril = p.medications.find((m) => m.substance === 'Ramipril');
  ramipril.status = 'unchanged';
  const idx = p.medications.indexOf(ramipril);
  p.medications[idx] = withReconcile(ramipril, { role: 'superseded', key: 'ramipril', supersededBy: 'x', docLabel: '03.11.2026 Medikationsplan' });
  assert.equal(ids(safetyFlags(p)).includes('ramipril-sacubitril'), false);
  p.medications[idx] = withReconcile(ramipril, { role: 'current', key: 'ramipril', docLabel: 'x', alsoIn: 1, conflicts: [] });
  assert.equal(ids(safetyFlags(p)).includes('ramipril-sacubitril'), true);
});

test('a superseded NSAID does not trigger the NSAID/anticoagulant flag', () => {
  const p = byName('Sedlmair');
  const ibuprofen = p.medications.find((m) => m.substance === 'Ibuprofen');
  ibuprofen.status = 'unchanged';
  p.medications[p.medications.indexOf(ibuprofen)] = withReconcile(ibuprofen, { role: 'superseded', key: 'ibuprofen', supersededBy: 'x', docLabel: 'old' });
  assert.equal(ids(safetyFlags(p)).includes('nsaid-anticoagulant'), false);
});

test('a reconciliation conflict becomes a please-check flag naming the medicine, both documents and both entries', () => {
  const p = byName('Brunnhuber');
  const apixaban = p.medications.find((m) => m.substance === 'Apixaban');
  p.medications[p.medications.indexOf(apixaban)] = withReconcile(apixaban, {
    role: 'current', key: 'apixaban', docLabel: '30.10.2026 Entlassungsbericht', alsoIn: 1,
    conflicts: [{ otherId: 'm99', otherDoc: '03.11.2026 Medikationsplan', currentDoc: '30.10.2026 Entlassungsbericht', otherSummary: '5 mg 1-0-1-0', currentSummary: '2.5 mg 1-0-1-0' }],
  });
  const flag = safetyFlags(p).find((f) => f.id === `medication-conflict-${apixaban.id}`);
  assert.ok(flag, 'conflict flag present');
  assert.match(flag.message, /Apixaban/);
  assert.match(flag.message, /03\.11\.2026 Medikationsplan/);
  assert.match(flag.message, /30\.10\.2026 Entlassungsbericht/);
  assert.match(flag.message, /5 mg/);
  assert.match(flag.message, /2\.5 mg/);
  assert.match(flag.message, /please check/i);
  assert.doesNotMatch(flag.message, /should (take|stop|start)/i);
  assert.deepEqual(flag.itemIds.sort(), [apixaban.id, 'm99'].sort());
});

test('a current entry without conflicts adds no conflict flag', () => {
  const p = byName('Brunnhuber');
  const apixaban = p.medications.find((m) => m.substance === 'Apixaban');
  p.medications[p.medications.indexOf(apixaban)] = withReconcile(apixaban, { role: 'current', key: 'apixaban', docLabel: 'x', alsoIn: 1, conflicts: [] });
  assert.equal(safetyFlags(p).some((f) => f.id.startsWith('medication-conflict')), false);
});

test('a reconciliation conflict on a diagnosis becomes a please-check flag naming both documents', () => {
  const p = byName('Brunnhuber');
  const d = p.diagnoses[0];
  p.diagnoses[0] = withReconcile(d, {
    role: 'current', key: 'hyperkalemia', docLabel: '30.10.2026 discharge letter', alsoIn: 1,
    conflicts: [{ otherId: 'dx99', otherDoc: '03.11.2026 medication plan', currentDoc: '30.10.2026 discharge letter', otherSummary: 'confirmed, active', currentSummary: 'confirmed, resolved' }],
  });
  const flag = safetyFlags(p).find((f) => f.id === `medication-conflict-${d.id}` || f.id === `diagnosis-conflict-${d.id}`);
  assert.ok(flag, 'conflict flag present');
  assert.match(flag.message, /Hyperkali/);
  assert.match(flag.message, /03\.11\.2026 medication plan/);
  assert.match(flag.message, /confirmed, active/);
  assert.match(flag.message, /confirmed, resolved/);
  assert.match(flag.message, /please check/i);
  assert.deepEqual(flag.itemIds.sort(), [d.id, 'dx99'].sort());
});

test('the allergy conflict message names each allergen once, not every wording of it', () => {
  const p = byName('Brunnhuber');
  p.allergies = [
    { id: 'n', text: 'keine bekannt', source: { page: 1, bbox: null, handwritten: false }, confidence: 0.9 },
    { id: 'k1', text: 'Jodhaltige Kontrastmittel (Urtikaria 2019) – Koronarangiographie unter Prämedikation (Prednisolon/Clemastin) komplikationslos.', source: { page: 3, bbox: null, handwritten: false }, confidence: 0.9, reconcile: { role: 'current', key: 'contrast-agent', docLabel: 'x', alsoIn: 2, conflicts: [] } },
    { id: 'k2', text: 'Kontrastmittel (jodhaltig)', source: { page: 4, bbox: null, handwritten: false }, confidence: 0.9, reconcile: { role: 'superseded', key: 'contrast-agent', supersededBy: 'k1', docLabel: 'y', sameDocument: false } },
    { id: 'k3', text: 'KM (Urtikaria 2019)', source: { page: 4, bbox: null, handwritten: false }, confidence: 0.9, reconcile: { role: 'superseded', key: 'contrast-agent', supersededBy: 'k1', docLabel: 'z', sameDocument: false } },
  ];
  const flag = safetyFlags(p).find((f) => f.id === 'allergy-conflict');
  assert.equal(flag.message, 'Documents disagree about allergies (Jodhaltige Kontrastmittel vs "keine bekannt"), please check.');
  assert.deepEqual(flag.itemIds.sort(), ['k1', 'n']);
});

test('every flag carries a code and params so the screen can show it in the current language', async () => {
  const { flagMessage } = await import('../shared/flags.js');
  const { setLanguage } = await import('../shared/i18n.js');
  const patient = byName('Brunnhuber');
  const flags = safetyFlags(patient);
  assert.ok(flags.length > 0);
  for (const f of flags) {
    assert.equal(typeof f.code, 'string');
    assert.equal(typeof f.params, 'object');
    assert.equal(flagMessage(f), f.message, 'English text matches the stored message');
  }
  const empty = safetyFlags({ id: 'p9', name: 'Erika Mustermann', diagnoses: [], medications: [], allergies: [], followups: [], freetext: [] });
  assert.equal(empty[0].code, 'nothingExtracted');
  setLanguage('de');
  assert.equal(flagMessage(empty[0]), 'Für Erika Mustermann wurde nichts gelesen, bitte den Scan prüfen.');
  assert.equal(flagMessage({ code: 'nsaidAnticoagulant', params: {} }), 'Ein NSAR und ein Antikoagulans sind beide aufgeführt und nicht abgesetzt, bitte prüfen.');
  assert.equal(flagMessage({ message: 'Old flag without a code' }), 'Old flag without a code');
  setLanguage('en');
});
