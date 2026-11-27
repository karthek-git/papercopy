import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatItemText, initialSelection, confirmedPayload } from '../shared/review.js';

const src = { page: 1, bbox: null, handwritten: false };
const med = (over) => ({ id: 'm1', text: 'x', substance: 'Apixaban', strength: '2.5 mg', scheduleRaw: '1-0-1-0', status: 'changed', change: { from: '5 mg', to: '2.5 mg' }, note: null, source: src, confidence: 0.95, ...over });
const dx = (over) => ({ id: 'd1', text: 'Harnwegsinfekt', certainty: 'confirmed', status: 'active', change: null, source: src, confidence: 0.95, ...over });
const plain = (id, text, confidence = 0.95) => ({ id, text, source: src, confidence });

test('medication copy text includes strength, schedule and the change', () => {
  assert.equal(formatItemText('medication', med()), 'Apixaban 2.5 mg, 1-0-1-0 (changed: 5 mg -> 2.5 mg)');
});

test('a medication with only a substance yields just the substance', () => {
  const text = formatItemText('medication', med({ strength: null, scheduleRaw: null, change: null, status: 'unchanged' }));
  assert.equal(text, 'Apixaban');
  assert.doesNotMatch(text, /undefined|null|,\s*$/);
});

test('status words are appended for stopped, paused, temporary and new medications', () => {
  const base = { strength: null, scheduleRaw: null, change: null, substance: 'Metformin' };
  assert.equal(formatItemText('medication', med({ ...base, status: 'stopped' })), 'Metformin (stopped)');
  assert.equal(formatItemText('medication', med({ ...base, status: 'paused' })), 'Metformin (paused)');
  assert.equal(formatItemText('medication', med({ ...base, status: 'temporary' })), 'Metformin (temporary)');
  assert.equal(formatItemText('medication', med({ ...base, status: 'new' })), 'Metformin (new)');
});

test('a changed medication without old and new values says (changed)', () => {
  assert.equal(formatItemText('medication', med({ strength: null, scheduleRaw: null, change: null })), 'Apixaban (changed)');
});

test('diagnosis copy text carries certainty or status in English, nothing for plain active', () => {
  assert.equal(formatItemText('diagnosis', dx({ certainty: 'suspected' })), 'Harnwegsinfekt (suspected)');
  assert.equal(formatItemText('diagnosis', dx({ certainty: 'excluded' })), 'Harnwegsinfekt (excluded)');
  assert.equal(formatItemText('diagnosis', dx({ status: 'resolved' })), 'Harnwegsinfekt (resolved)');
  assert.equal(formatItemText('diagnosis', dx({ status: 'history' })), 'Harnwegsinfekt (history)');
  assert.equal(formatItemText('diagnosis', dx({})), 'Harnwegsinfekt');
});

test('allergy, follow-up and free text copy text have their prefixes', () => {
  assert.equal(formatItemText('allergy', plain('a1', 'Penicillin')), 'Allergy: Penicillin');
  assert.equal(formatItemText('followup', plain('f1', 'Kontrolle in 1 Woche')), 'Follow-up: Kontrolle in 1 Woche');
  assert.equal(formatItemText('freetext', plain('t1', 'Magnesium')), 'Note: Magnesium');
});

test('copy text for umlauts and a missing text never contains undefined or null', () => {
  assert.equal(formatItemText('allergy', plain('a1', 'Jodhaltiges Kontrastmittel für Ärzte')), 'Allergy: Jodhaltiges Kontrastmittel für Ärzte');
  assert.doesNotMatch(formatItemText('freetext', { id: 't', source: src, confidence: 1 }), /undefined|null/);
});

const patient = () => ({
  id: 'p1', name: 'A', dob: '1950-01-01', documents: [],
  diagnoses: [dx({ id: 'd1', confidence: 0.95 }), dx({ id: 'd2', confidence: 0.4 })],
  medications: [med({ id: 'm1', confidence: 0.7 }), med({ id: 'm2', confidence: 0.69 })],
  allergies: [plain('a1', 'Penicillin', 0.9)], followups: [plain('f1', 'x', 0.5)], freetext: [],
});

test('initialSelection pre-ticks items with confidence >= 0.7 only', () => {
  assert.deepEqual(initialSelection(patient()).sort(), ['a1', 'd1', 'm1']);
});

test('confirmedPayload keeps only the selected items and carries flags with the patient id', () => {
  const flags = { p1: [{ id: 'allergy-conflict', severity: 'check', message: 'please check', itemIds: ['a1'] }] };
  const out = confirmedPayload([patient()], { p1: ['d1', 'a1'] }, flags);
  assert.deepEqual(out.confirmedIds, { p1: ['d1', 'a1'] });
  assert.deepEqual(out.patients[0].diagnoses.map((d) => d.id), ['d1']);
  assert.deepEqual(out.patients[0].medications, []);
  assert.deepEqual(out.patients[0].allergies.map((a) => a.id), ['a1']);
  assert.equal(out.flags[0].patientId, 'p1');
});

test('a patient with nothing selected gets an empty id list, not undefined', () => {
  const out = confirmedPayload([patient()], {}, {});
  assert.deepEqual(out.confirmedIds, { p1: [] });
  assert.equal(out.patients[0].medications.length, 0);
});

test('confirmedPayload does not mutate its input', () => {
  const p = patient();
  confirmedPayload([p], { p1: ['d1'] }, {});
  assert.equal(p.medications.length, 2);
});

import { toKeyboardItems } from '../shared/review.js';

test('toKeyboardItems returns only selected items with kind, label and the copy text', () => {
  const p = patient();
  const out = toKeyboardItems(p, ['m1', 'a1']);
  assert.deepEqual(out.map((i) => [i.id, i.kind]), [['m1', 'medication'], ['a1', 'allergy']]);
  assert.equal(out[0].text, 'Apixaban 2.5 mg, 1-0-1-0 (changed: 5 mg -> 2.5 mg)');
  assert.equal(out[0].label, 'Apixaban');
  assert.equal(out[1].text, 'Allergy: Penicillin');
});

test('toKeyboardItems truncates a 100-character label to 40 characters ending in an ellipsis and contains no patient name', () => {
  const p = { ...patient(), name: 'Walter Brunnhuber' };
  p.medications[0] = med({ id: 'm1', substance: 'A'.repeat(100) });
  const [item] = toKeyboardItems(p, ['m1']);
  assert.equal(item.label.length, 40);
  assert.ok(item.label.endsWith('…'));
  assert.equal(JSON.stringify(toKeyboardItems(p, ['m1', 'd1', 'a1'])).includes(p.name), false);
});

test('toKeyboardItems caps very long text at 2000 characters', () => {
  const p = patient();
  p.freetext = [plain('t1', 'x'.repeat(5000))];
  const [item] = toKeyboardItems(p, ['t1']);
  assert.equal(item.text.length, 2000);
});

import { formatSectionText, formatReportText } from '../shared/review.js';

const fullPatient = () => ({
  id: 'p1', name: 'Walter Brunnhuber', dob: '1946-03-04', documents: [],
  diagnoses: [dx({ id: 'd1', text: 'Hyperkaliämie, behoben', status: 'resolved' }), dx({ id: 'd2', text: 'Herzinsuffizienz' })],
  medications: [med({ id: 'm1' }), med({ id: 'm2', substance: 'Metformin', strength: null, scheduleRaw: null, change: null, status: 'stopped' })],
  allergies: [plain('a1', 'jodhaltiges Kontrastmittel')],
  followups: [plain('f1', 'Kreatinin in 1 Woche')],
  freetext: [plain('t1', 'Magnesium')],
});

test('formatItemText can drop the kind prefix for use under a heading', () => {
  assert.equal(formatItemText('allergy', plain('a1', 'Penicillin'), { label: false }), 'Penicillin');
  assert.equal(formatItemText('followup', plain('f1', 'Kontrolle'), { label: false }), 'Kontrolle');
  assert.equal(formatItemText('freetext', plain('t1', 'Magnesium'), { label: false }), 'Magnesium');
  assert.equal(formatItemText('allergy', plain('a1', 'Penicillin')), 'Allergy: Penicillin');
});

test('formatSectionText joins the item lines with new lines, in the item copy format', () => {
  const p = fullPatient();
  assert.equal(
    formatSectionText('medication', p.medications),
    'Apixaban 2.5 mg, 1-0-1-0 (changed: 5 mg -> 2.5 mg)\nMetformin (stopped)',
  );
  assert.equal(formatSectionText('allergy', p.allergies), 'Allergy: jodhaltiges Kontrastmittel');
  assert.equal(formatSectionText('medication', []), '');
});

test('formatReportText gives a header, headed sections with bullets, and the flags', () => {
  const flags = [{ id: 'x', severity: 'check', message: 'Documents disagree about allergies, please check.', itemIds: [] }];
  const text = formatReportText(fullPatient(), ['d1', 'd2', 'm1', 'm2', 'a1', 'f1', 't1'], flags);
  assert.equal(text, [
    'Walter Brunnhuber, born 1946-03-04',
    'Diagnoses\n- Hyperkaliämie, behoben (resolved)\n- Herzinsuffizienz',
    'Medications\n- Apixaban 2.5 mg, 1-0-1-0 (changed: 5 mg -> 2.5 mg)\n- Metformin (stopped)',
    'Allergies\n- jodhaltiges Kontrastmittel',
    'Follow-ups\n- Kreatinin in 1 Woche',
    'Other\n- Magnesium',
    'Please check\n- Documents disagree about allergies, please check.',
  ].join('\n\n'));
});

test('formatReportText only includes ticked items and skips empty sections', () => {
  const text = formatReportText(fullPatient(), ['m2', 't1']);
  assert.equal(text, 'Walter Brunnhuber, born 1946-03-04\n\nMedications\n- Metformin (stopped)\n\nOther\n- Magnesium');
  assert.doesNotMatch(text, /Diagnoses|Allergies|Follow-ups|Please check/);
});

test('formatReportText leaves out an unknown birth date and returns empty text when nothing is ticked', () => {
  const p = { ...fullPatient(), dob: null };
  assert.match(formatReportText(p, ['m2']), /^Walter Brunnhuber\n\n/);
  assert.equal(formatReportText(fullPatient(), []), '');
  assert.doesNotMatch(formatReportText(fullPatient(), ['d1', 'm1', 'a1']), /undefined|null/);
});

test('initialSelection does not pre-tick superseded (outdated) entries, but keeps current ones ticked', () => {
  const p = patient();
  p.medications = [
    med({ id: 'cur', confidence: 0.95, reconcile: { role: 'current', key: 'apixaban', docLabel: 'x', alsoIn: 1, conflicts: [] } }),
    med({ id: 'old', confidence: 0.95, reconcile: { role: 'superseded', key: 'apixaban', supersededBy: 'cur', docLabel: 'y' } }),
    med({ id: 'plain', confidence: 0.95 }),
  ];
  const ticked = initialSelection(p);
  assert.ok(ticked.includes('cur'));
  assert.ok(ticked.includes('plain'));
  assert.equal(ticked.includes('old'), false);
});

test('copied text follows the language: German labels, status words and header', async () => {
  const { setLanguage } = await import('../shared/i18n.js');
  const { formatReportText } = await import('../shared/review.js');
  setLanguage('de');
  try {
    assert.equal(formatItemText('medication', med()), 'Apixaban 2.5 mg, 1-0-1-0 (geändert: 5 mg -> 2.5 mg)');
    assert.equal(formatItemText('medication', med({ status: 'stopped', change: null })), 'Apixaban 2.5 mg, 1-0-1-0 (abgesetzt)');
    assert.equal(formatItemText('allergy', plain('a1', 'Penicillin')), 'Allergie: Penicillin');
    assert.equal(formatItemText('followup', plain('f1', 'Kontrolle in 4 Wochen')), 'Nachsorge: Kontrolle in 4 Wochen');
    assert.equal(formatItemText('freetext', plain('t1', 'Bitte Kreatinin')), 'Hinweis: Bitte Kreatinin');
    const patient = { id: 'p1', name: 'Erika Mustermann', dob: '1950-01-02', diagnoses: [dx()], medications: [], allergies: [], followups: [], freetext: [] };
    const report = formatReportText(patient, ['d1'], [{ id: 'x', message: 'ignored', code: 'nothingExtracted', params: { name: 'Erika Mustermann' } }]);
    assert.match(report, /^Erika Mustermann, geboren am 1950-01-02/);
    assert.match(report, /Diagnosen\n- Harnwegsinfekt/);
    assert.match(report, /Bitte prüfen\n- Für Erika Mustermann wurde nichts gelesen/);
  } finally {
    setLanguage('en');
  }
});
