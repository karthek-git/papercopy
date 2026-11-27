import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseSchedule,
  normalizeMedStatus,
  normalizeCertainty,
  groupPatients,
} from '../shared/rules.js';

test('parseSchedule parses 1-0-1-0', () => {
  assert.deepEqual(parseSchedule('1-0-1-0'), { morning: 1, noon: 0, evening: 1, night: 0 });
});

test('parseSchedule treats a three-part schedule as morning-noon-evening with night 0', () => {
  assert.deepEqual(parseSchedule('1-0-1'), { morning: 1, noon: 0, evening: 1, night: 0 });
});

test('parseSchedule parses night-only 0-0-0-1', () => {
  assert.deepEqual(parseSchedule('0-0-0-1'), { morning: 0, noon: 0, evening: 0, night: 1 });
});

test('parseSchedule parses fractions written as 1/2 and ½', () => {
  const expected = { morning: 0.5, noon: 0, evening: 0.5, night: 0 };
  assert.deepEqual(parseSchedule('1/2-0-1/2-0'), expected);
  assert.deepEqual(parseSchedule('½-0-½-0'), expected);
});

test('parseSchedule tolerates surrounding text, spaces and en dashes', () => {
  assert.deepEqual(parseSchedule(' Ramipril 5 1–0–0–0 '), { morning: 1, noon: 0, evening: 0, night: 0 });
});

test('parseSchedule returns null for garbage and empty input', () => {
  assert.equal(parseSchedule('abc'), null);
  assert.equal(parseSchedule(''), null);
  assert.equal(parseSchedule(null), null);
  assert.equal(parseSchedule('1-0'), null);
  assert.equal(parseSchedule('1-0-1-0-1'), null);
});

test('normalizeMedStatus maps German status words', () => {
  assert.equal(normalizeMedStatus('NEU'), 'new');
  assert.equal(normalizeMedStatus('Dosis reduziert'), 'changed');
  assert.equal(normalizeMedStatus('Dosis erhöht'), 'changed');
  assert.equal(normalizeMedStatus('abgesetzt'), 'stopped');
  assert.equal(normalizeMedStatus('STOP!'), 'stopped');
  assert.equal(normalizeMedStatus('pausiert seit 17.11'), 'paused');
  assert.equal(normalizeMedStatus('befristet'), 'temporary');
  assert.equal(normalizeMedStatus('völlig unbekannt'), null);
});

test('normalizeCertainty maps suspected, history and excluded words', () => {
  assert.equal(normalizeCertainty('V.a. Harnwegsinfekt'), 'suspected');
  assert.equal(normalizeCertainty('Z.n. Pneumonie'), 'history');
  assert.equal(normalizeCertainty('Ausschluss einer Embolie'), 'excluded');
  assert.equal(normalizeCertainty('Hyperkaliämie behoben'), null);
});

const mk = (name, dob, extra = {}) => ({
  name, dob, documents: [], diagnoses: [], medications: [], allergies: [], followups: [], freetext: [], ...extra,
});
const med = (id, substance) => ({ id, text: substance, substance, source: { page: 1, bbox: null, handwritten: false }, confidence: 0.9 });

test('groupPatients keeps same-name patients with different birth dates separate', () => {
  const out = groupPatients([mk('Anna Müller', '1950-01-02'), mk('Anna Müller', '1971-05-06')]);
  assert.equal(out.length, 2);
});

test('groupPatients merges records with the same name and birth date', () => {
  const out = groupPatients([
    mk('Walter Brunnhuber', '1946-03-04', { medications: [med('m1', 'Apixaban')] }),
    mk('Brunnhuber, Walter', '1946-03-04', { medications: [med('m1', 'Torasemid')] }),
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0].medications.length, 2);
  const ids = out[0].medications.map((m) => m.id);
  assert.equal(new Set(ids).size, 2, 'merged ids stay unique');
});

test('groupPatients merges a record without birth date into the single same-name patient', () => {
  const out = groupPatients([mk('Anton Sedlmair', '1952-07-08'), mk('Anton Sedlmair', null)]);
  assert.equal(out.length, 1);
  assert.equal(out[0].dob, '1952-07-08');
});

test('groupPatients does not guess when a no-birth-date record matches two patients', () => {
  const out = groupPatients([mk('Anna Müller', '1950-01-02'), mk('Anna Müller', '1971-05-06'), mk('Anna Müller', null)]);
  assert.equal(out.length, 3);
});
