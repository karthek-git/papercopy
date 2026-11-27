import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXTRACTION_SCHEMA, EXTRACTION_TOOL, validateExtraction } from '../shared/schema.js';

const source = { page: 1, bbox: null, handwritten: false };
const patient = (over = {}) => ({
  name: 'Walter Brunnhuber', dob: '1946-03-04', documents: [], diagnoses: [], medications: [],
  allergies: [], followups: [], freetext: [], ...over,
});
const med = (over = {}) => ({
  id: 'm1', text: 'Apixaban 2.5 mg 1-0-1-0', substance: 'Apixaban', strength: '2.5 mg',
  scheduleRaw: '1-0-1-0', status: 'changed', change: { from: '5 mg', to: '2.5 mg' }, note: null,
  source, confidence: 0.97, ...over,
});

test('EXTRACTION_TOOL wraps the schema under the name record_extraction', () => {
  assert.equal(EXTRACTION_TOOL.name, 'record_extraction');
  assert.equal(EXTRACTION_TOOL.schema, EXTRACTION_SCHEMA);
  assert.equal(EXTRACTION_SCHEMA.type, 'object');
  assert.deepEqual(EXTRACTION_SCHEMA.required, ['patients']);
});

test('validateExtraction accepts a valid extraction', () => {
  const r = validateExtraction({ patients: [patient({ medications: [med()] })] });
  assert.equal(r.ok, true);
  assert.equal(r.value.patients[0].medications[0].substance, 'Apixaban');
});

test('validateExtraction rejects input without patients', () => {
  assert.equal(validateExtraction({}).ok, false);
  assert.equal(validateExtraction(null).ok, false);
  assert.equal(validateExtraction({ patients: 'x' }).ok, false);
});

test('validateExtraction rejects an unknown medication status and names the path', () => {
  const r = validateExtraction({ patients: [patient({ medications: [med({ status: 'maybe' })] })] });
  assert.equal(r.ok, false);
  assert.match(r.error, /patients\[0\]\.medications\[0\]\.status/);
});

test('validateExtraction rejects confidence outside 0..1', () => {
  const r = validateExtraction({ patients: [patient({ medications: [med({ confidence: 1.5 })] })] });
  assert.equal(r.ok, false);
});

test('validateExtraction makes duplicate item ids unique within a patient without mutating input', () => {
  const input = { patients: [patient({ medications: [med(), med({ substance: 'Torasemid' })] })] };
  const r = validateExtraction(input);
  assert.equal(r.ok, true);
  const ids = r.value.patients[0].medications.map((m) => m.id);
  assert.equal(new Set(ids).size, 2);
  assert.equal(input.patients[0].medications[1].id, 'm1');
});
