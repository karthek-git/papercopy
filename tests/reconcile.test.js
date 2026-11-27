import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSubstance, docTier, reconcilePatient } from '../shared/reconcile.js';

const src = (page) => ({ page, bbox: null, handwritten: false });
const med = (id, substance, page, o = {}) => ({
  id, text: `${substance} ${o.strength ?? ''}`.trim(), substance, strength: o.strength ?? null,
  scheduleRaw: o.scheduleRaw ?? null, status: o.status ?? 'unchanged', change: o.change ?? null, note: null,
  source: src(page), confidence: 0.9,
});
const patient = (docs, meds) => ({
  id: 'p1', name: 'Walter Brunnhuber', dob: '1946-02-07', documents: docs.map(([type, date, page]) => ({ type, date, page })),
  diagnoses: [], medications: meds, allergies: [], followups: [], freetext: [],
});
const byId = (p, id) => p.medications.find((m) => m.id === id);

const DISCHARGE = ['Entlassungsbericht', '2026-10-30', 1];
const OLD_DISCHARGE = ['Entlassbrief', '2026-08-21', 2];
const PLAN = ['Medikationsplan', '2026-11-03', 3];
const ER = ['Ambulanter Kurzbericht – Notfallbehandlung', '2026-08-14', 4];

test('normalizeSubstance ignores case, accents, spaces and slashes spacing, and maps brand names', () => {
  assert.equal(normalizeSubstance('Sacubitril / Valsartan'), normalizeSubstance('sacubitril/valsartan'));
  assert.equal(normalizeSubstance('Xarelto'), normalizeSubstance('Rivaroxaban'));
  assert.equal(normalizeSubstance('Eliquis'), normalizeSubstance('Apixaban'));
  assert.equal(normalizeSubstance(' Pantoprazol '), 'pantoprazol');
  assert.equal(normalizeSubstance(null), null);
  assert.equal(normalizeSubstance('   '), null);
});

test('different drugs with similar names are never merged', () => {
  assert.notEqual(normalizeSubstance('Metoprolol'), normalizeSubstance('Metformin'));
  assert.notEqual(normalizeSubstance('Amlodipin'), normalizeSubstance('Amiodaron'));
});

test('docTier ranks discharge letters and reports above plans, ER forms and unknown documents', () => {
  assert.equal(docTier('Entlassungsbericht'), 2);
  assert.equal(docTier('Pneumologischer Entlassbrief – Entlassmedikation'), 2);
  assert.equal(docTier('Kardiologischer Bericht zur elektiven Kardioversion (Fax)'), 2);
  assert.equal(docTier('Arztbrief'), 2);
  assert.equal(docTier('Medikationsplan'), 1);
  assert.equal(docTier('Ambulanter Kurzbericht – Notfallbehandlung'), 1);
  assert.equal(docTier('ER form'), 1);
  assert.equal(docTier(''), 0);
  assert.equal(docTier(undefined), 0);
});

test('the discharge letter beats a later-dated medication plan, and the plan is kept as superseded', () => {
  const p = patient([DISCHARGE, PLAN], [
    med('d1', 'Apixaban', 1, { strength: '2,5 mg', scheduleRaw: '1-0-1-0' }),
    med('p1', 'Apixaban', 3, { strength: '5 mg', scheduleRaw: '1-0-1-0' }),
  ]);
  const out = reconcilePatient(p);
  assert.equal(byId(out, 'd1').reconcile.role, 'current');
  assert.equal(byId(out, 'p1').reconcile.role, 'superseded');
  assert.equal(byId(out, 'p1').reconcile.supersededBy, 'd1');
  assert.equal(out.medications.length, 2, 'nothing is deleted');
});

test('a later-dated plan that disagrees with the discharge letter is reported as a conflict on the current entry', () => {
  const p = patient([DISCHARGE, PLAN], [
    med('d1', 'Apixaban', 1, { strength: '2,5 mg' }),
    med('p1', 'Apixaban', 3, { strength: '5 mg' }),
  ]);
  const conflicts = byId(reconcilePatient(p), 'd1').reconcile.conflicts;
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].otherId, 'p1');
  assert.match(conflicts[0].otherDoc, /03\.11\.2026/);
  assert.match(conflicts[0].currentDoc, /30\.10\.2026/);
  assert.match(conflicts[0].otherSummary, /5 mg/);
  assert.match(conflicts[0].currentSummary, /2,5 mg/);
});

test('a later-dated plan that agrees with the discharge letter is not a conflict', () => {
  const p = patient([DISCHARGE, PLAN], [
    med('d1', 'Bisoprolol', 1, { strength: '2,5 mg', scheduleRaw: '1-0-0-0' }),
    med('p1', 'Bisoprolol', 3, { strength: '2.5 mg', scheduleRaw: '1 – 0 – 0 – 0' }),
  ]);
  const out = reconcilePatient(p);
  assert.equal(byId(out, 'p1').reconcile.role, 'superseded');
  assert.deepEqual(byId(out, 'd1').reconcile.conflicts ?? [], []);
});

test('a plan that says stopped while the discharge letter says active is a conflict', () => {
  const p = patient([DISCHARGE, PLAN], [
    med('d1', 'Metformin', 1, { status: 'unchanged' }),
    med('p1', 'Metformin', 3, { status: 'stopped' }),
  ]);
  assert.equal(byId(reconcilePatient(p), 'd1').reconcile.conflicts.length, 1);
});

test('an older discharge letter is superseded by a newer one without a conflict, even when the doses differ', () => {
  const p = patient([DISCHARGE, OLD_DISCHARGE], [
    med('new', 'Apixaban', 1, { strength: '2,5 mg' }),
    med('old', 'Apixaban', 2, { strength: '5 mg' }),
  ]);
  const out = reconcilePatient(p);
  assert.equal(byId(out, 'new').reconcile.role, 'current');
  assert.equal(byId(out, 'old').reconcile.role, 'superseded');
  assert.deepEqual(byId(out, 'new').reconcile.conflicts ?? [], []);
});

test('an ER form older than the plan never beats it, and an entry only in a plan stays current', () => {
  const p = patient([PLAN, ER], [
    med('plan', 'Ramipril', 3, { strength: '5 mg' }),
    med('er', 'Ramipril', 4, { strength: '5 mg' }),
    med('only', 'Atorvastatin', 3, { strength: '40 mg' }),
  ]);
  const out = reconcilePatient(p);
  assert.equal(byId(out, 'plan').reconcile.role, 'current');
  assert.equal(byId(out, 'er').reconcile.role, 'superseded');
  assert.equal(byId(out, 'only').reconcile?.role ?? 'current', 'current');
});

test('brand and generic names are grouped, and a combination product is one group', () => {
  const p = patient([DISCHARGE, OLD_DISCHARGE], [
    med('a', 'Rivaroxaban', 1, { strength: '15 mg' }),
    med('b', 'Xarelto', 2, { strength: '20 mg' }),
    med('c', 'Sacubitril/Valsartan', 1),
    med('d', 'Sacubitril / Valsartan', 2),
  ]);
  const out = reconcilePatient(p);
  assert.equal(byId(out, 'b').reconcile.supersededBy, 'a');
  assert.equal(byId(out, 'd').reconcile.supersededBy, 'c');
});

test('undated documents rank below dated ones of the same kind, and a missing document ranks lowest', () => {
  const p = patient([['Entlassbrief', null, 1], ['Entlassungsbericht', '2026-10-30', 2]], [
    med('undated', 'Torasemid', 1, { strength: '10 mg' }),
    med('dated', 'Torasemid', 2, { strength: '20 mg' }),
    med('nodoc', 'Torasemid', 0, { strength: '5 mg' }),
  ]);
  const out = reconcilePatient(p);
  assert.equal(byId(out, 'dated').reconcile.role, 'current');
  assert.equal(byId(out, 'undated').reconcile.role, 'superseded');
  assert.equal(byId(out, 'nodoc').reconcile.role, 'superseded');
});

test('a page without its own document entry belongs to the nearest earlier document', () => {
  const p = patient([['Entlassungsbericht', '2026-10-30', 1], ['Medikationsplan', '2026-11-03', 5]], [
    med('letter-p2', 'Apixaban', 2, { strength: '2,5 mg' }),   // page 2 continues the letter on page 1
    med('plan-p6', 'Apixaban', 6, { strength: '5 mg' }),       // page 6 continues the plan on page 5
  ]);
  const out = reconcilePatient(p);
  assert.equal(byId(out, 'letter-p2').reconcile.role, 'current');
  assert.match(byId(out, 'plan-p6').reconcile.docLabel, /Medikationsplan/);
});

test('on a tie the entry on the later page wins', () => {
  const p = patient([['Entlassungsbericht', '2026-10-30', 1], ['Entlassungsbericht', '2026-10-30', 2]], [
    med('first', 'Amiodaron', 1), med('second', 'Amiodaron', 2),
  ]);
  const out = reconcilePatient(p);
  assert.equal(byId(out, 'second').reconcile.role, 'current');
});

test('single entries, entries without a substance, and an empty list are left alone', () => {
  const p = patient([DISCHARGE], [med('x', 'Pantoprazol', 1), { ...med('y', 'Zzz', 1), substance: null }]);
  const out = reconcilePatient(p);
  assert.equal(byId(out, 'x').reconcile?.role ?? 'current', 'current');
  assert.equal(byId(out, 'y').reconcile, undefined);
  assert.deepEqual(reconcilePatient(patient([], [])).medications, []);
});

test('reconcilePatient does not change its input and keeps every field of every item', () => {
  const p = patient([DISCHARGE, PLAN], [med('d1', 'Apixaban', 1, { strength: '2,5 mg' }), med('p1', 'Apixaban', 3, { strength: '5 mg' })]);
  const copy = structuredClone(p);
  const out = reconcilePatient(p);
  assert.deepEqual(p, copy);
  assert.equal(byId(out, 'p1').strength, '5 mg');
  assert.equal(byId(out, 'p1').source.page, 3);
});

test('a medicine only in an ER form older than the latest discharge letter is marked outdated, with the reason', () => {
  const p = patient([DISCHARGE, ER], [
    med('d1', 'Apixaban', 1, { strength: '2,5 mg' }),
    med('heparin', 'Heparin', 4, { strength: '5.000 IE' }),
  ]);
  const out = reconcilePatient(p);
  assert.equal(byId(out, 'heparin').reconcile.role, 'superseded');
  assert.equal(byId(out, 'heparin').reconcile.supersededBy, null);
  assert.match(byId(out, 'heparin').reconcile.reason, /30\.10\.2026/);
  assert.equal(byId(out, 'd1').reconcile?.role ?? 'current', 'current');
});

test('a medicine only in a later-dated plan stays current (it is not older than the discharge letter)', () => {
  const p = patient([DISCHARGE, PLAN], [med('d1', 'Apixaban', 1), med('plan-only', 'Metoprolol', 3, { strength: '47,5 mg' })]);
  assert.equal(byId(reconcilePatient(p), 'plan-only').reconcile?.role ?? 'current', 'current');
});

test('without any discharge letter or report nothing is marked outdated because of its age', () => {
  const p = patient([PLAN, ER], [med('plan-only', 'Metoprolol', 3), med('er-only', 'Heparin', 4)]);
  const out = reconcilePatient(p);
  assert.equal(byId(out, 'er-only').reconcile?.role ?? 'current', 'current');
  assert.equal(byId(out, 'plan-only').reconcile?.role ?? 'current', 'current');
});

test('a discharge letter without any medication entries does not make older entries outdated', () => {
  const p = patient([DISCHARGE, ER], [med('er-only', 'Heparin', 4)]); // nothing on the discharge letter's page
  assert.equal(byId(reconcilePatient(p), 'er-only').reconcile?.role ?? 'current', 'current');
});

test('an older discharge letter entry that the newest letter omits is left current (only secondary documents age out)', () => {
  const p = patient([DISCHARGE, OLD_DISCHARGE], [med('new', 'Apixaban', 1), med('old-only', 'Lorazepam', 2)]);
  assert.equal(byId(reconcilePatient(p), 'old-only').reconcile?.role ?? 'current', 'current');
});

import { readFileSync } from 'node:fs';
import { safetyFlags } from '../shared/flags.js';

test('real model output for the Brunnhuber stack (7 pages, 3 batches) reconciles to the brief\'s answer key', () => {
  // fixtures/brunnhuber-merged.json is real Azure output for the fictional sample patient.
  const merged = JSON.parse(readFileSync(new URL('../fixtures/brunnhuber-merged.json', import.meta.url), 'utf8'));
  const p = reconcilePatient(merged[0]);
  const current = p.medications.filter((m) => m.reconcile?.role !== 'superseded');
  const names = current.map((m) => m.substance).sort();
  assert.deepEqual(names, ['Amiodaron', 'Apixaban', 'Atorvastatin', 'Bisoprolol', 'Empagliflozin', 'Metformin', 'Pantoprazol', 'Ramipril', 'Sacubitril/Valsartan', 'Torasemid']);
  const status = (n) => current.find((m) => m.substance === n).status;
  assert.equal(status('Ramipril'), 'stopped');
  assert.equal(status('Metformin'), 'stopped');
  assert.equal(status('Apixaban'), 'changed');
  assert.equal(status('Torasemid'), 'changed');
  assert.equal(status('Sacubitril/Valsartan'), 'new');
  // The outdated 03.11 plan is flagged for exactly the four medicines where it disagrees with the 30.10 letter.
  const conflicted = safetyFlags(p).filter((f) => f.id.startsWith('medication-conflict')).map((f) => f.message.split(':')[0]).sort();
  assert.deepEqual(conflicted, ['Apixaban', 'Metformin', 'Ramipril', 'Torasemid']);
  // August ER treatments are aged out, and the stale Ramipril entry no longer triggers the Sacubitril flag.
  for (const name of ['Heparin', 'Metoprolol', 'Furosemid']) {
    assert.equal(p.medications.find((m) => m.substance === name).reconcile.role, 'superseded', name);
  }
  assert.equal(safetyFlags(p).some((f) => f.id === 'ramipril-sacubitril'), false);
});
