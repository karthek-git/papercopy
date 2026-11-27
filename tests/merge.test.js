import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeBatches } from '../shared/merge.js';

const src = { page: 1, bbox: null, handwritten: false };
const med = (id, substance) => ({ id, text: substance, substance, strength: null, scheduleRaw: null, status: 'unchanged', change: null, note: null, source: src, confidence: 0.9 });
const patient = (id, name, dob, meds = []) => ({ id, name, dob, documents: [], diagnoses: [], medications: meds, allergies: [], followups: [], freetext: [] });

test('the same patient in two batches becomes one patient with unique item ids', () => {
  const out = mergeBatches([
    { patients: [patient('p1', 'Walter Brunnhuber', '1946-02-07', [med('m1', 'Apixaban')])] },
    { patients: [patient('p1', 'Walter Brunnhuber', '1946-02-07', [med('m1', 'Torasemid')])] },
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0].medications.length, 2);
  assert.equal(new Set(out[0].medications.map((m) => m.id)).size, 2);
});

test('patients with different birth dates stay separate and ids are renumbered p1, p2', () => {
  const out = mergeBatches([
    { patients: [patient('p1', 'Renate Kowalski', '1959-11-19')] },
    { patients: [patient('p1', 'Renate Kowalsky', '1959-09-11'), patient('p2', 'Anton Sedlmair', '1952-11-30')] },
  ]);
  assert.deepEqual(out.map((p) => p.id), ['p1', 'p2', 'p3']);
  assert.deepEqual(out.map((p) => p.name), ['Renate Kowalski', 'Renate Kowalsky', 'Anton Sedlmair']);
});

test('no results gives no patients', () => {
  assert.deepEqual(mergeBatches([]), []);
});
