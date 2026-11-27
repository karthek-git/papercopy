import { en } from './i18n/en.js';
import { de } from './i18n/de.js';

// Tiny translation layer shared by the browser and Node. No framework; English is the fallback.
// The current language is module state so non-React code (camera errors, copied text) can use t() too.

export const LANGUAGES = ['en', 'de'];
const DICTIONARIES = { en, de };
let current = 'en';

/** @param {string|null|undefined} preference 'system' | 'en' | 'de' (anything else counts as 'system')
 *  @param {readonly string[]|undefined} systemLanguages e.g. navigator.languages
 *  @returns {'en'|'de'} */
export function resolveLanguage(preference, systemLanguages) {
  if (LANGUAGES.includes(preference)) return preference;
  for (const tag of systemLanguages ?? []) {
    const base = String(tag).toLowerCase().split('-')[0];
    if (LANGUAGES.includes(base)) return base;
  }
  return 'en';
}

export function setLanguage(language) {
  current = LANGUAGES.includes(language) ? language : 'en';
}

export const getLanguage = () => current;

export const plainKeys = (dictionary) => Object.keys(dictionary).filter((key) => !/\.(one|other)$/.test(key));

function lookup(key, count) {
  const dictionary = DICTIONARIES[current];
  if (count !== undefined) {
    const form = count === 1 ? 'one' : 'other';
    const plural = dictionary[`${key}.${form}`] ?? en[`${key}.${form}`];
    if (plural !== undefined) return plural;
  }
  return dictionary[key] ?? en[key];
}

/** True when the key has a text (used to translate status words, falling back to the raw value). */
export const hasText = (key) => lookup(key) !== undefined;

/** Translates `key`; `{name}` placeholders are filled from params, `count` picks the plural form. */
export function t(key, params = {}) {
  const text = lookup(key, params.count);
  if (text === undefined) return key;
  return text.replace(/\{(\w+)\}/g, (whole, name) => (name in params ? String(params[name]) : whole));
}

/** Like t(), but placeholder values may be React nodes: returns an array of strings and nodes. */
export function tParts(key, params = {}) {
  const text = lookup(key, params.count);
  if (text === undefined) return [key];
  const out = [];
  let last = 0;
  for (const match of text.matchAll(/\{(\w+)\}/g)) {
    if (match.index > last) out.push(text.slice(last, match.index));
    out.push(match[1] in params ? params[match[1]] : match[0]);
    last = match.index + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** reconcile labels an unlabelled document 'unknown document'; show that in the current language. */
export const docName = (label) => (label === 'unknown document' ? t('doc.unknown') : label);

/** Status/certainty word (new, stopped, suspected, ...) in the current language; unknown words pass through. */
export const statusLabel = (value) => (hasText(`status.${value}`) ? t(`status.${value}`) : String(value));
