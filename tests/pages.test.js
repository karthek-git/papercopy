import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzePages, filterExcludedPages } from '../shared/pages.js';

const src = (page) => ({ page, bbox: null, handwritten: false });
const med = (id, page) => ({ id, text: id, substance: id, strength: null, scheduleRaw: null, status: 'unchanged', change: null, note: null, source: src(page), confidence: 0.9 });
const dx = (id, page) => ({ id, text: id, certainty: 'confirmed', status: 'active', change: null, source: src(page), confidence: 0.9 });
const patient = (id, name, { meds = [], dxs = [], docs = [] } = {}) => ({
  id, name, dob: null, documents: docs.map((page) => ({ type: 'letter', date: null, page })),
  diagnoses: dxs, medications: meds, allergies: [], followups: [], freetext: [],
});

const brunnhuber = () => patient('p1', 'Walter Brunnhuber', { docs: [1, 2, 3], meds: [med('m1', 1), med('m2', 2), med('m3', 3)] });
const sedlmair = () => patient('p2', 'Anton Sedlmair', { docs: [4], dxs: [dx('d1', 4), dx('d2', 5)] });

test('a single patient has no other pages and is the main patient', () => {
  const a = analyzePages([brunnhuber()], 3);
  assert.equal(a.mainPatientId, 'p1');
  assert.deepEqual(a.otherPages, []);
  assert.deepEqual(a.unassignedPages, []);
  assert.deepEqual(a.patientPages, { p1: [1, 2, 3] });
});

test('with two patients the one with more pages is main and the other pages are "other"', () => {
  const a = analyzePages([sedlmair(), brunnhuber()], 5);
  assert.equal(a.mainPatientId, 'p1');
  assert.deepEqual(a.otherPages, [4, 5]);
  assert.deepEqual(a.pageOwner, { 1: 'p1', 2: 'p1', 3: 'p1', 4: 'p2', 5: 'p2' });
});

test('a tie goes to the patient with more items, then to the one on the earlier page', () => {
  const x = patient('p1', 'X', { meds: [med('a', 1), med('b', 1)] });
  const y = patient('p2', 'Y', { meds: [med('c', 2)] });
  assert.equal(analyzePages([y, x], 2).mainPatientId, 'p1');
  const u = patient('p1', 'U', { meds: [med('a', 3)] });
  const v = patient('p2', 'V', { meds: [med('c', 1)] });
  assert.equal(analyzePages([u, v], 3).mainPatientId, 'p2');
});

test('a page shared by two patients belongs to the one with more items on it', () => {
  const x = patient('p1', 'X', { meds: [med('a', 1), med('b', 1), med('c', 1)] });
  const y = patient('p2', 'Y', { meds: [med('d', 1)] });
  const a = analyzePages([x, y], 1);
  assert.equal(a.pageOwner[1], 'p1');
  assert.deepEqual(a.otherPages, []);
});

test('pages that produced nothing are reported as unassigned', () => {
  const a = analyzePages([brunnhuber()], 6);
  assert.deepEqual(a.unassignedPages, [4, 5, 6]);
});

test('an empty patient or no patients never throws', () => {
  assert.deepEqual(analyzePages([], 3).unassignedPages, [1, 2, 3]);
  assert.equal(analyzePages([], 3).mainPatientId, null);
  const empty = patient('p1', 'Nobody');
  const a = analyzePages([empty], 2);
  assert.deepEqual(a.otherPages, []);
});

test('invalid page numbers are ignored', () => {
  const odd = patient('p1', 'X', { meds: [med('a', 0), med('b', -2), med('c', Number.NaN), med('d', 2)] });
  assert.deepEqual(analyzePages([odd], 2).patientPages, { p1: [2] });
});

test('filterExcludedPages removes items and documents on excluded pages without changing the input', () => {
  const input = [sedlmair(), brunnhuber()];
  const out = filterExcludedPages(input, new Set([3]));
  const b = out.find((p) => p.id === 'p1');
  assert.deepEqual(b.medications.map((m) => m.id), ['m1', 'm2']);
  assert.deepEqual(b.documents.map((d) => d.page), [1, 2]);
  assert.equal(input[1].medications.length, 3);
});

test('a patient whose items are all on excluded pages is dropped, but an originally empty patient is kept', () => {
  const dropped = filterExcludedPages([sedlmair(), brunnhuber()], new Set([4, 5]));
  assert.deepEqual(dropped.map((p) => p.id), ['p1']);
  const kept = filterExcludedPages([patient('p9', 'Nobody')], new Set([1]));
  assert.deepEqual(kept.map((p) => p.id), ['p9']);
});

test('an empty exclusion set returns equal patients', () => {
  assert.deepEqual(filterExcludedPages([brunnhuber()], new Set()), [brunnhuber()]);
});
