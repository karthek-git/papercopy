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
