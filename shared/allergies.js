// Helpers for allergy entries. Pure code, shared by reconciliation, safety flags and the FHIR mapper.
import { plain } from './text.js';

const NO_KNOWN_ALLERGY = /keine\s+(?:bekannt|allergie)|\bnka\b|no known allerg/i;

/** True for a statement like "keine bekannt" / "NKA" / "no known allergies". */
export function isNoKnownAllergy(text) {
  return typeof text === 'string' && NO_KNOWN_ALLERGY.test(text);
}

// Allergens that are written in several ways across documents. Anything else is keyed by its name.
const ALLERGEN_RULES = [
  ['contrast-agent', /kontrastmittel|\bkm\b|jodhaltig|contrast (?:agent|media)/],
  ['penicillin', /penicillin|beta-?laktam/],
  ['latex', /\blatex\b/],
  ['nickel', /\bnickel\b/],
];

// Words that say how an allergy was noted, not what it is: "NEU: Metamizol" is about Metamizol.
const STATUS_PREFIX = /^\s*(?:neu|new|nb|achtung|bekannt)\s*[:!-]\s*/i;
const GENERIC_SUFFIX = /[-\s]+(?:allergie|unverträglichkeit|unvertraeglichkeit|intoleranz|überempfindlichkeit)$/i;

/**
 * The allergen's short name: the text before the first bracket, comma, colon or dash, without a status
 * prefix ("NEU:") or a generic suffix ("-Unverträglichkeit"). Falls back to the whole wording when
 * nothing meaningful is left, so unrelated allergies never share a name.
 */
export function allergenLabel(text) {
  const whole = String(text ?? '').trim();
  const cut = whole.replace(STATUS_PREFIX, '').split(/[(,;:–—]|\s-\s/)[0].trim().replace(GENERIC_SUFFIX, '').trim();
  return cut.length >= 3 ? cut : whole;
}

/** A key naming the allergen, or null for an empty text or a "no known allergy" statement. */
export function allergenKey(text) {
  if (typeof text !== 'string' || text.trim() === '' || isNoKnownAllergy(text)) return null;
  const n = plain(text);
  for (const [key, re] of ALLERGEN_RULES) if (re.test(n)) return key;
  const label = plain(allergenLabel(text));
  return label ? `text:${label}` : null;
}
