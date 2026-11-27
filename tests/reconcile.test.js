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

import { conditionKey, followupTopics, dueDate } from '../shared/reconcile.js';
import { allergenKey } from '../shared/allergies.js';

// ---------- diagnoses ----------
const dxItem = (id, text, page, o = {}) => ({ id, text, certainty: o.certainty ?? 'confirmed', status: o.status ?? 'active', change: null, source: src(page), confidence: 0.9 });
const fuItem = (id, text, page) => ({ id, text, source: src(page), confidence: 0.9 });
const full = (docs, { dxs = [], fus = [], meds = [] } = {}) => ({ ...patient(docs, meds), diagnoses: dxs, followups: fus });
const dxById = (p, id) => p.diagnoses.find((d) => d.id === id);
const fuById = (p, id) => p.followups.find((f) => f.id === id);
const role = (item) => item.reconcile?.role ?? 'current';

test('conditionKey puts different wordings of heart failure into one group', () => {
  const k = conditionKey('Herzinsuffizienz mit reduzierter Ejektionsfraktion (HFrEF), LVEF 35 %');
  assert.equal(k, 'heart-failure');
  for (const t of ['HFrEF mit LVEF 35 %', 'Akut dekompensierte Herzinsuffizienz bei HFrEF', 'V.a. kardiale Dekompensation', 'Global reduzierte LV-Funktion, a.e. tachykardieinduziert']) {
    assert.equal(conditionKey(t), k, t);
  }
});

test('conditionKey separates atrial fibrillation, cardioversion and myocardial injury even when the words overlap', () => {
  assert.equal(conditionKey('Tachykardes Vorhofflimmern, Erstdiagnose 14.08.2026'), 'atrial-fibrillation');
  assert.equal(conditionKey('Persistierendes Vorhofflimmern (ED 08/2026)'), 'atrial-fibrillation');
  assert.equal(conditionKey('Z.n. erfolgreicher elektrischer Kardioversion am 15.09.2026 bei persistierendem Vorhofflimmern'), 'cardioversion');
  assert.equal(conditionKey('Myokardschädigung (Troponin-Anstieg) bei tachykardem Vorhofflimmern'), 'myocardial-injury');
  assert.equal(conditionKey('V.a. NSTEMI (Troponin-Dynamik)'), 'nstemi');
  assert.equal(conditionKey('NSTEMI ausgeschlossen'), 'nstemi');
});

test('conditionKey never merges acute kidney injury with chronic kidney disease, or pulmonary with arterial hypertension', () => {
  assert.equal(conditionKey('Akutes Nierenversagen (AKIN 2) bei chronischer Niereninsuffizienz'), 'acute-kidney-injury');
  for (const t of ['Chronische Niereninsuffizienz G3a (Kreatinin 1,4 mg/dl)', 'CKD G3a', 'Niereninsuff. (Krea 1,4)']) assert.equal(conditionKey(t), 'chronic-kidney-disease', t);
  assert.equal(conditionKey('Arterielle Hypertonie'), 'hypertension');
  assert.equal(conditionKey('Art. Hypertonie'), 'hypertension');
  assert.equal(conditionKey('V.a. pulmonale Hypertonie, a.e. Gruppe 3 bei COPD'), 'pulmonary-hypertension');
  assert.notEqual(conditionKey('Hyperkaliämie (K⁺ 6,1 mmol/l) – behoben'), conditionKey('Hypokaliämie (K⁺ 2,9 mmol/l)'));
});

test('conditionKey separates diabetes types and falls back to the exact wording for unknown conditions', () => {
  assert.equal(conditionKey('Diabetes mellitus Typ 2 (HbA1c 6,8 %)'), 'diabetes-type-2');
  assert.equal(conditionKey('DM Typ 2'), 'diabetes-type-2');
  assert.equal(conditionKey('Diabetes mellitus Typ 1 seit 1984'), 'diabetes-type-1');
  assert.equal(conditionKey('Primäres Weitwinkelglaukom beidseits'), conditionKey('primäres weitwinkelglaukom  beidseits '));
  assert.notEqual(conditionKey('Glaukom'), conditionKey('Katarakt'));
  assert.equal(conditionKey(''), null);
  assert.equal(conditionKey(null), null);
});

test('the same condition in an older letter is superseded by the newest discharge letter, nothing deleted', () => {
  const p = full([DISCHARGE, OLD_DISCHARGE], { dxs: [
    dxItem('new', 'Akut dekompensierte Herzinsuffizienz bei HFrEF, NYHA IV', 1),
    dxItem('old', 'Herzinsuffizienz mit reduzierter Ejektionsfraktion (HFrEF), NYHA II', 2),
  ] });
  const out = reconcilePatient(p);
  assert.equal(role(dxById(out, 'new')), 'current');
  assert.equal(dxById(out, 'old').reconcile.role, 'superseded');
  assert.equal(dxById(out, 'old').reconcile.supersededBy, 'new');
  assert.equal(out.diagnoses.length, 2);
  assert.match(dxById(out, 'old').text, /NYHA II/);
});

test('an excluded diagnosis in the newest letter supersedes an earlier suspected one', () => {
  const p = full([DISCHARGE, ER], { dxs: [dxItem('ex', 'NSTEMI ausgeschlossen', 1, { certainty: 'excluded' }), dxItem('sus', 'V.a. NSTEMI (Troponin-Dynamik)', 4, { certainty: 'suspected' })] });
  const out = reconcilePatient(p);
  assert.equal(role(dxById(out, 'ex')), 'current');
  assert.equal(dxById(out, 'sus').reconcile.role, 'superseded');
});

test('a diagnosis that appears only in an old fax or ER form is never aged out', () => {
  const p = full([DISCHARGE, ER], { dxs: [dxItem('d1', 'Koronare Herzkrankheit', 1), dxItem('glaukom', 'Primäres Weitwinkelglaukom beidseits', 4)] });
  assert.equal(role(dxById(reconcilePatient(p), 'glaukom')), 'current');
});

test('identical wording of an unknown condition in two documents is grouped, different conditions are not', () => {
  const p = full([DISCHARGE, OLD_DISCHARGE], { dxs: [dxItem('a', 'Glaukom', 1), dxItem('b', 'Glaukom', 2), dxItem('c', 'Katarakt', 2)] });
  const out = reconcilePatient(p);
  assert.equal(dxById(out, 'b').reconcile.role, 'superseded');
  assert.equal(role(dxById(out, 'c')), 'current');
});

test('a later-dated plan that disagrees about a diagnosis status raises a conflict on the current entry', () => {
  const p = full([DISCHARGE, PLAN], { dxs: [
    dxItem('cur', 'Hyperkaliämie (K+ 6,1) – behoben', 1, { status: 'resolved' }),
    dxItem('plan', 'Hyperkaliämie', 3, { status: 'active' }),
  ] });
  const c = dxById(reconcilePatient(p), 'cur').reconcile.conflicts;
  assert.equal(c.length, 1);
  assert.match(c[0].otherSummary, /active/);
  assert.match(c[0].currentSummary, /resolved/);
});

test('an older letter that differs about a diagnosis is not a conflict', () => {
  const p = full([DISCHARGE, OLD_DISCHARGE], { dxs: [dxItem('cur', 'Hyperkaliämie', 1, { status: 'resolved' }), dxItem('old', 'Hyperkaliämie', 2, { status: 'active' })] });
  assert.deepEqual(dxById(reconcilePatient(p), 'cur').reconcile.conflicts, []);
});

// ---------- follow-ups ----------
test('followupTopics recognises the common follow-up tasks and nothing for unknown text', () => {
  assert.deepEqual(followupTopics('Kontrolle von Kreatinin und Kalium in 1 Woche.'), ['creatinine-potassium']);
  assert.deepEqual(followupTopics('Tägliche Gewichtskontrolle; bei Zunahme > 2 kg in 3 Tagen Vorstellung'), ['daily-weight']);
  assert.deepEqual(followupTopics('Echokardiographische Kontrolle in 3 Monaten; bei persistierender LVEF ≤ 35 % Evaluation einer ICD-Implantation').sort(), ['echo', 'icd']);
  assert.deepEqual(followupTopics('Kardiologische Wiedervorstellung mit Echokardiographie.'), ['echo']);
  assert.deepEqual(followupTopics('Bitte um Übernahme bzw. Mitbeurteilung'), []);
});

test('dueDate reads intervals, ranges, explicit dates and month/year, and ignores conditions', () => {
  assert.equal(dueDate('Kontrolle in 1 Woche', '2026-10-30'), '2026-11-06');
  assert.equal(dueDate('TSH, fT4, Leberwerte und EKG in 6 Wochen', '2026-09-16'), '2026-10-28');
  assert.equal(dueDate('Steigerung in 2–4 Wochen empfohlen', '2026-10-30'), '2026-11-27');
  assert.equal(dueDate('Evaluation nach 3 Monaten', '2026-10-30'), '2027-01-30');
  assert.equal(dueDate('Termin am 15.09.2026 in der Kardiologie', null), '2026-09-15');
  assert.equal(dueDate('Echokardiographische Kontrolle 11/2026', null), '2026-11-30');
  assert.equal(dueDate('Evaluation (ca. 01/2027)', null), '2027-01-31');
  assert.equal(dueDate('Kontrolle in 1 Woche', null), null, 'an interval needs a base date');
  assert.equal(dueDate('bei Zunahme > 2 kg in 3 Tagen Vorstellung', '2026-08-21'), null, 'a condition is not a due date');
  assert.equal(dueDate('Nach Rücksprache', '2026-08-21'), null);
});

const BASE_FU_DOCS = [['Entlassungsbericht', '2026-10-30', 1], ['Entlassbrief', '2026-08-21', 2], ['Kardiologischer Arztbrief', '2026-09-16', 3], ER];

test('a follow-up an older letter repeats is superseded by the newest letter, with the reason', () => {
  const p = full(BASE_FU_DOCS, { fus: [fuItem('new', 'Kontrolle von Kreatinin und Kalium in 1 Woche.', 1), fuItem('old', 'Kontrolle von Kreatinin und Kalium in 1 Woche', 2)] });
  const out = reconcilePatient(p);
  assert.equal(role(fuById(out, 'new')), 'current');
  assert.equal(fuById(out, 'old').reconcile.role, 'superseded');
  assert.match(fuById(out, 'old').reconcile.reason, /30\.10\.2026/);
});

test('a bundled older follow-up is superseded only when the newer documents cover all of its tasks', () => {
  const bundled = 'Echokardiographische Kontrolle in 3 Monaten; bei persistierender LVEF ≤ 35 % Evaluation einer ICD-Implantation';
  const covered = full(BASE_FU_DOCS, { fus: [fuItem('e', 'Kardiologische Wiedervorstellung mit Echokardiographie.', 1), fuItem('i', 'Evaluation einer ICD-Implantation nach 3 Monaten', 1), fuItem('b', bundled, 2)] });
  assert.equal(fuById(reconcilePatient(covered), 'b').reconcile.role, 'superseded');
  const partial = full(BASE_FU_DOCS, { fus: [fuItem('e', 'Kardiologische Wiedervorstellung mit Echokardiographie.', 1), fuItem('b', bundled, 2)] });
  assert.equal(role(fuById(reconcilePatient(partial), 'b')), 'current');
});

test('follow-ups with no recognisable task are never covered, and conditional lines never age by due date', () => {
  const p = full(BASE_FU_DOCS, { fus: [
    fuItem('new', 'Kontrolle von Kreatinin und Kalium in 1 Woche.', 1),
    fuItem('odd', 'Bitte um Übernahme bzw. Mitbeurteilung', 2),
    fuItem('cond', 'Bei Zunahme > 2 kg in 3 Tagen Vorstellung in der Praxis', 2),
  ] });
  const out = reconcilePatient(p);
  assert.equal(role(fuById(out, 'odd')), 'current');
  assert.equal(role(fuById(out, 'cond')), 'current');
});

test('a follow-up whose due date fell before the latest discharge letter is marked as probably done', () => {
  const p = full(BASE_FU_DOCS, { fus: [
    fuItem('tsh', 'TSH, fT4, Leberwerte und EKG in 6 Wochen (Amiodaron)', 3),
    fuItem('termin', 'Elektive Kardioversion; Termin am 15.09.2026 in der Kardiologie', 2),
    fuItem('week', 'Kontrolle des Gewichts in 1 Woche', 1),
    fuItem('anchor', 'Kardiologische Wiedervorstellung', 1),
  ] });
  const out = reconcilePatient(p);
  assert.equal(fuById(out, 'tsh').reconcile.role, 'superseded');
  assert.match(fuById(out, 'tsh').reconcile.reason, /28\.10\.2026/);
  assert.equal(fuById(out, 'termin').reconcile.role, 'superseded');
  assert.equal(role(fuById(out, 'week')), 'current', 'due after the latest letter, in the latest letter itself');
});

test('a follow-up from an ER form older than the latest discharge letter is marked outdated', () => {
  const p = full(BASE_FU_DOCS, { fus: [fuItem('now', 'Kardiologische Wiedervorstellung', 1), fuItem('er', 'Stationäre Aufnahme K3, Koro geplant', 4)] });
  assert.equal(fuById(reconcilePatient(p), 'er').reconcile.role, 'superseded');
});

test('without a newer authoritative document no follow-up is aged out or covered', () => {
  const p = full([PLAN, ER], { fus: [fuItem('a', 'Kontrolle von Kreatinin und Kalium in 1 Woche', 3), fuItem('b', 'Kontrolle von Kreatinin und Kalium in 1 Woche', 4)] });
  const out = reconcilePatient(p);
  assert.equal(role(fuById(out, 'a')), 'current');
  assert.equal(role(fuById(out, 'b')), 'current');
});

test('real Brunnhuber output: 34 diagnoses become 12 conditions and 12 follow-ups become 5 tasks, medications unchanged', () => {
  const merged = JSON.parse(readFileSync(new URL('../fixtures/brunnhuber-merged.json', import.meta.url), 'utf8'));
  const p = reconcilePatient(merged[0]);
  const curDx = p.diagnoses.filter((d) => role(d) !== 'superseded');
  assert.equal(p.diagnoses.length, 34);
  assert.equal(new Set(curDx.map((d) => conditionKey(d.text))).size, curDx.length, 'one current entry per condition');
  assert.equal(curDx.length, 12);
  const keys = curDx.map((d) => conditionKey(d.text)).sort();
  assert.deepEqual(keys, ['acute-kidney-injury', 'atrial-fibrillation', 'cardioversion', 'chronic-kidney-disease', 'coronary-artery-disease', 'diabetes-type-2', 'heart-failure', 'hyperkalemia', 'hypertension', 'myocardial-injury', 'nstemi', 'tur-p'].sort());
  const nstemi = curDx.find((d) => conditionKey(d.text) === 'nstemi');
  assert.equal(nstemi.certainty, 'excluded');
  const curFu = p.followups.filter((f) => role(f) !== 'superseded');
  assert.equal(curFu.length, 5);
  assert.ok(curFu.every((f) => f.source.page <= 2), 'all current follow-ups come from the 30.10 letter');
  assert.equal(p.medications.filter((m) => role(m) !== 'superseded').length, 10);
});

// ---------- findings from the real Kowalski stack ----------
test('dueDate uses the latest date of a line, so a plan with future dates is not treated as done', () => {
  const cycles = 'CAPOX-Zyklusplan (Tag 1 / letzter Capecitabin-Tag): 06.10. / 19.10.2026, 27.10. / 09.11.2026, 08.12. / 21.12.2026';
  assert.equal(dueDate('Zyklus 1 am 06.10.2026, Zyklus 4 am 08.12.2026 bis 21.12.2026', '2026-10-08'), '2026-12-21');
  assert.equal(dueDate(cycles, '2026-10-08'), '2026-12-21');
  assert.equal(dueDate('Termin am 15.09.2026, Kontrolle 11/2026', null), '2026-11-30');
});

test('a follow-up plan that still has future dates is not marked as done', () => {
  const docs = [['Entlassungsbericht', '2026-11-24', 1], ['Therapiebericht', '2026-10-08', 2]];
  const p = full(docs, { fus: [
    fuItem('anchor', 'Kalium und Kreatinin am 27.11.2026 beim Hausarzt', 1),
    fuItem('plan', 'Zyklusplan: Zyklus 1 am 06.10.2026, Zyklus 4 am 08.12.2026', 2),
    fuItem('past', 'Tumorkonferenz am 16.09.2026', 2),
  ] });
  const out = reconcilePatient(p);
  assert.equal(role(fuById(out, 'plan')), 'current');
  assert.equal(fuById(out, 'past').reconcile.role, 'superseded');
});

test('an entry repeated in the same document is labelled as repeated, one from an older document is not', () => {
  const docs = [['Entlassungsbericht', '2026-10-30', 1], ['Entlassungsbericht', '2026-10-30', 2], ['Entlassbrief', '2026-08-21', 3]];
  const p = full(docs, { dxs: [
    dxItem('a', 'Akutes Nierenversagen', 1),
    dxItem('same', 'Exsikkose mit akutem Nierenversagen (AKIN 1)', 2),
    dxItem('older', 'Akutes Nierenversagen', 3),
  ] });
  const out = reconcilePatient(p);
  // On a tie the later page is current, so the page-1 line is the repeated one.
  assert.equal(role(dxById(out, 'same')), 'current');
  assert.equal(dxById(out, 'a').reconcile.sameDocument, true);
  assert.equal(dxById(out, 'older').reconcile.sameDocument, false);
});

test('conditionKey knows colon cancer (suspected and confirmed wordings), hypothyroidism, depression, TIA, iron deficiency anaemia and COPD', () => {
  assert.equal(conditionKey('Tumor des Colon ascendens – V.a. Kolonkarzinom im vorläufigen Entlassbrief'), 'colon-cancer');
  assert.equal(conditionKey('Adenokarzinom des Colon ascendens, pT3 pN1a (1/24) cM0'), 'colon-cancer');
  assert.equal(conditionKey('Hypothyreose nach Strumektomie (2008)'), 'hypothyroidism');
  assert.equal(conditionKey('Rezidivierende depressive Störung, gegenwärtig remittiert'), 'depression');
  assert.equal(conditionKey('Z.n. TIA 2021'), 'tia');
  assert.equal(conditionKey('Eisenmangelanämie; Z.n. i.v. Eisensubstitution'), 'iron-deficiency-anemia');
  assert.equal(conditionKey('Infektexazerbation einer COPD GOLD 3 / Gruppe E'), 'copd');
  assert.notEqual(conditionKey('Hashimoto-Thyreoiditis, euthyreot unter Substitution'), 'hypothyroidism');
});

test('real Kowalski output (7 pages): follow-ups with passed dates age out, the cycle plan with future dates stays, repeated lines are labelled', () => {
  // fixtures/kowalski-merged.json is real Azure output for the fictional sample patient.
  const p = reconcilePatient(JSON.parse(readFileSync(new URL('../fixtures/kowalski-merged.json', import.meta.url), 'utf8'))[0]);
  const outdated = p.followups.filter((f) => role(f) === 'superseded').map((f) => f.text);
  assert.equal(outdated.length, 3);
  assert.ok(outdated.some((t) => /Hautklammern/.test(t)));
  assert.ok(outdated.some((t) => /Tumorkonferenz/.test(t)));
  assert.ok(outdated.some((t) => /Schwerpunktpraxis/.test(t)));
  const plan = p.followups.find((f) => /CAPOX-Zyklusplan/.test(f.text));
  assert.equal(role(plan), 'current');
  const colon = p.diagnoses.filter((d) => conditionKey(d.text) === 'colon-cancer');
  assert.equal(colon.filter((d) => role(d) !== 'superseded').length, 1, 'one current colon cancer entry');
  const repeated = p.diagnoses.filter((d) => d.reconcile?.sameDocument === true);
  assert.ok(repeated.some((d) => /Exsikkose/.test(d.text)), 'the repeated AKI line is labelled as repeated');
  assert.equal(p.diagnoses.length, 21);
  assert.equal(p.diagnoses.filter((d) => role(d) !== 'superseded').length, 15);
});

// ---------- allergies ----------
const alItem = (id, text, page) => ({ id, text, source: src(page), confidence: 0.9 });
const withAllergies = (docs, als) => ({ ...patient(docs, []), allergies: als });
const alById = (p, id) => p.allergies.find((a) => a.id === id);

test('the same allergen written differently in several documents is grouped, newest authoritative entry is current', () => {
  const p = withAllergies([DISCHARGE, OLD_DISCHARGE, PLAN, ER], [
    alItem('letter', 'Jodhaltige Kontrastmittel (Urtikaria 2019) – Koronarangiographie unter Prämedikation', 2),
    alItem('plan', 'Kontrastmittel (jodhaltig)', 3),
    alItem('er', 'KM (Urtikaria 2019)', 4),
  ]);
  const out = reconcilePatient(p);
  assert.equal(role(alById(out, 'letter')), 'current');
  assert.equal(alById(out, 'plan').reconcile.supersededBy, 'letter');
  assert.equal(alById(out, 'er').reconcile.supersededBy, 'letter');
  assert.equal(out.allergies.length, 3, 'nothing deleted');
});

test('an allergy that only an older document mentions is never aged out, even when the newest letter is silent', () => {
  const p = withAllergies([DISCHARGE, OLD_DISCHARGE], [alItem('pen', 'Penicillin (Exanthem)', 2)]);
  assert.equal(role(alById(reconcilePatient(p), 'pen')), 'current');
});

test('different allergens are never merged', () => {
  const p = withAllergies([DISCHARGE, OLD_DISCHARGE], [alItem('a', 'Penicillin', 1), alItem('b', 'Metamizol', 2), alItem('c', 'Kontrastmittel', 2)]);
  const out = reconcilePatient(p);
  for (const id of ['a', 'b', 'c']) assert.equal(role(alById(out, id)), 'current', id);
});

test('repeated "keine bekannt" statements are grouped and the newest is current', () => {
  const p = withAllergies([DISCHARGE, OLD_DISCHARGE], [alItem('new', 'keine bekannt', 1), alItem('old', 'Keine Allergien bekannt', 2)]);
  const out = reconcilePatient(p);
  assert.equal(role(alById(out, 'new')), 'current');
  assert.equal(alById(out, 'old').reconcile.role, 'superseded');
});

test('a current "keine bekannt" with an older documented allergy stays, is not pre-ticked, and names the allergy', () => {
  const p = withAllergies([DISCHARGE, OLD_DISCHARGE], [alItem('none', 'keine bekannt', 1), alItem('km', 'Jodhaltige Kontrastmittel (Urtikaria 2019)', 2)]);
  const out = reconcilePatient(p);
  const none = alById(out, 'none').reconcile;
  assert.notEqual(none.role, 'superseded');
  assert.equal(none.defaultTicked, false);
  assert.deepEqual(none.contradicts, ['Jodhaltige Kontrastmittel']);
  assert.equal(role(alById(out, 'km')), 'current', 'the documented allergy is untouched');
});

test('a "keine bekannt" that is older than every documented allergy is marked outdated', () => {
  const p = withAllergies([DISCHARGE, OLD_DISCHARGE], [alItem('none', 'keine bekannt', 2), alItem('km', 'Kontrastmittel (Urtikaria)', 1)]);
  const none = alById(reconcilePatient(p), 'none').reconcile;
  assert.equal(none.role, 'superseded');
  assert.match(none.reason, /later/i);
});

test('an undated "keine bekannt" is treated as contradicting (safe direction), and a lone statement is left alone', () => {
  const undated = withAllergies([['Entlassbrief', null, 1], DISCHARGE], [alItem('none', 'keine bekannt', 1), alItem('km', 'Kontrastmittel', 2)]);
  assert.equal(alById(reconcilePatient(undated), 'none').reconcile.defaultTicked, false);
  const lone = withAllergies([DISCHARGE], [alItem('none', 'keine bekannt', 1)]);
  assert.equal(alById(reconcilePatient(lone), 'none').reconcile, undefined);
});

test('real Brunnhuber output: three contrast-agent wordings collapse to one, and "keine bekannt" is flagged as contradicting', () => {
  const p = reconcilePatient(JSON.parse(readFileSync(new URL('../fixtures/brunnhuber-merged.json', import.meta.url), 'utf8'))[0]);
  assert.equal(p.allergies.length, 4);
  const current = p.allergies.filter((a) => role(a) !== 'superseded');
  assert.equal(current.length, 2);
  const none = current.find((a) => /keine bekannt/i.test(a.text));
  assert.equal(none.reconcile.defaultTicked, false);
  assert.ok(none.reconcile.contradicts.some((l) => /kontrastmittel/i.test(l)));
  assert.equal(current.filter((a) => allergenKey(a.text) === 'contrast-agent').length, 1);
});

test('real Kowalski output: the two Metamizol wordings and the two plaster lines group, nothing is hidden by a shared "NEU" prefix', () => {
  const p = reconcilePatient(JSON.parse(readFileSync(new URL('../fixtures/kowalski-merged.json', import.meta.url), 'utf8'))[0]);
  assert.equal(p.allergies.length, 4);
  const current = p.allergies.filter((a) => role(a) !== 'superseded');
  assert.equal(current.length, 2);
  assert.ok(current.some((a) => /Metamizol/.test(a.text)));
  assert.ok(current.some((a) => /Pflaster/.test(a.text)));
  assert.equal(current.some((a) => a.reconcile?.defaultTicked === false), false, 'no "keine bekannt" involved');
});
