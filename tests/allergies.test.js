import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isNoKnownAllergy, allergenKey, allergenLabel } from '../shared/allergies.js';

test('isNoKnownAllergy recognises German and English "no known allergy" statements', () => {
  for (const t of ['keine bekannt', 'Keine bekannt.', 'keine Allergien bekannt', 'Keine Allergie', 'NKA', 'No known allergies']) {
    assert.equal(isNoKnownAllergy(t), true, t);
  }
  for (const t of ['Jodhaltige Kontrastmittel (Urtikaria 2019)', 'Penicillin', 'Pflaster (Kontaktdermatitis)', '', null, undefined]) {
    assert.equal(isNoKnownAllergy(t), false, String(t));
  }
});

test('allergenKey groups the contrast-agent wordings and common allergens, and names negatives', () => {
  const contrast = allergenKey('Jodhaltige Kontrastmittel (Urtikaria 2019) – Koronarangiographie unter Prämedikation');
  assert.equal(contrast, 'contrast-agent');
  for (const t of ['Kontrastmittel (jodhaltig)', 'KM (Urtikaria 2019)', 'jodhaltiges Kontrastmittel', 'KM-Allergie: Prämedikation!']) assert.equal(allergenKey(t), contrast, t);
  assert.equal(allergenKey('Penicillin-Allergie'), 'penicillin');
  assert.equal(allergenKey('keine bekannt'), null);
});

test('allergenKey falls back to the allergen name before the first bracket or comma, so details do not split a group', () => {
  assert.equal(allergenKey('Metamizol (Exanthem 11/2026), neu'), allergenKey('Metamizol (Exanthem)'));
  assert.equal(allergenKey('Pflaster (Kontaktdermatitis)'), 'text:pflaster');
  assert.notEqual(allergenKey('Metamizol'), allergenKey('Penicillin'));
  assert.equal(allergenKey(''), null);
});

test('allergenLabel gives the short allergen name for messages', () => {
  assert.equal(allergenLabel('Jodhaltige Kontrastmittel (Urtikaria 2019) – Koronarangiographie'), 'Jodhaltige Kontrastmittel');
  assert.equal(allergenLabel('Metamizol (Exanthem 11/2026), neu'), 'Metamizol');
});

test('a status prefix such as NEU: is not mistaken for the allergen, so different allergies never merge', () => {
  assert.equal(allergenKey('NEU: Metamizol (Exanthem 11/2026)'), 'text:metamizol');
  assert.notEqual(allergenKey('NEU: Penicillin G'), allergenKey('NEU: Metamizol'));
  assert.notEqual(allergenKey('Neu: Erdnuss'), allergenKey('Neu: Sellerie'));
  assert.equal(allergenLabel('NEU: Metamizol (Exanthem 11/2026)'), 'Metamizol');
});

test('"Allergie" / "Unverträglichkeit" suffixes do not split the same allergen', () => {
  const metamizol = allergenKey('Metamizol');
  for (const t of ['Metamizol-Unverträglichkeit: generalisiertes makulopapulöses Exanthem', 'Metamizolallergie', 'Metamizol-Allergie (Exanthem)']) {
    assert.equal(allergenKey(t), t === 'Metamizolallergie' ? 'text:metamizolallergie' : metamizol, t);
  }
});

test('a label that is only a filler word falls back to the whole wording rather than one shared key', () => {
  assert.notEqual(allergenKey('Bekannt: Erdnuss'), allergenKey('Bekannt: Sellerie'));
});
