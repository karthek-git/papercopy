// Extraction schema and validator. Plain JS so it runs on server and in the browser.

const str = { type: 'string' };
const nullable = (schema) => ({ anyOf: [schema, { type: 'null' }] });
const strOrNull = nullable(str);
const change = nullable({
  type: 'object',
  properties: { from: str, to: str },
  required: ['from', 'to'],
  additionalProperties: false,
});
const source = {
  type: 'object',
  properties: {
    page: { type: 'integer' },
    bbox: nullable({ type: 'array', items: { type: 'number' } }),
    handwritten: { type: 'boolean' },
  },
  required: ['page', 'bbox', 'handwritten'],
  additionalProperties: false,
};

const base = { id: str, text: str, source, confidence: { type: 'number' } };
const obj = (props) => ({
  type: 'object',
  properties: props,
  required: Object.keys(props),
  additionalProperties: false,
});

export const CERTAINTIES = ['confirmed', 'suspected', 'excluded', 'history'];
export const DIAGNOSIS_STATUSES = ['active', 'resolved', 'history'];
export const MED_STATUSES = ['new', 'changed', 'unchanged', 'stopped', 'paused', 'temporary'];

const diagnosis = obj({
  ...base,
  certainty: { type: 'string', enum: CERTAINTIES },
  status: { type: 'string', enum: DIAGNOSIS_STATUSES },
  change,
});
const medication = obj({
  ...base,
  substance: str,
  strength: strOrNull,
  scheduleRaw: strOrNull,
  status: { type: 'string', enum: MED_STATUSES },
  change,
  note: strOrNull,
});
const plainItem = obj(base);
const documentInfo = obj({ type: str, date: strOrNull, page: { type: 'integer' } });

export const EXTRACTION_SCHEMA = obj({
  patients: {
    type: 'array',
    items: obj({
      name: str,
      dob: strOrNull,
      documents: { type: 'array', items: documentInfo },
      diagnoses: { type: 'array', items: diagnosis },
      medications: { type: 'array', items: medication },
      allergies: { type: 'array', items: plainItem },
      followups: { type: 'array', items: plainItem },
      freetext: { type: 'array', items: plainItem },
    }),
  },
});

export const EXTRACTION_TOOL = { name: 'record_extraction', schema: EXTRACTION_SCHEMA };

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function checkSource(s, path) {
  if (!isObj(s)) return `${path}: must be an object`;
  if (!Number.isFinite(s.page)) return `${path}.page: must be a number`;
  if (s.bbox != null && !(Array.isArray(s.bbox) && s.bbox.every(Number.isFinite))) return `${path}.bbox: must be numbers or null`;
  return null;
}

function checkItem(item, path, extra) {
  if (!isObj(item)) return `${path}: must be an object`;
  if (typeof item.id !== 'string' || item.id === '') return `${path}.id: must be a non-empty string`;
  if (typeof item.text !== 'string') return `${path}.text: must be a string`;
  if (!(typeof item.confidence === 'number' && item.confidence >= 0 && item.confidence <= 1)) {
    return `${path}.confidence: must be a number between 0 and 1`;
  }
  const s = checkSource(item.source, `${path}.source`);
  if (s) return s;
  return extra ? extra(item, path) : null;
}

const oneOf = (item, path, key, allowed) =>
  allowed.includes(item[key]) ? null : `${path}.${key}: must be one of ${allowed.join(', ')}`;

function uniqueIds(items) {
  const seen = new Set();
  return items.map((item) => {
    let id = item.id;
    for (let n = 2; seen.has(id); n += 1) id = `${item.id}-${n}`;
    seen.add(id);
    return id === item.id ? item : { ...item, id };
  });
}

/** Returns {ok:true, value} (a copy with unique ids per patient) or {ok:false, error}. */
export function validateExtraction(input) {
  if (!isObj(input) || !Array.isArray(input.patients)) return { ok: false, error: 'patients: must be an array' };
  const patients = [];
  for (let i = 0; i < input.patients.length; i += 1) {
    const p = input.patients[i];
    const at = `patients[${i}]`;
    if (!isObj(p)) return { ok: false, error: `${at}: must be an object` };
    if (typeof p.name !== 'string') return { ok: false, error: `${at}.name: must be a string` };
    if (p.dob != null && typeof p.dob !== 'string') return { ok: false, error: `${at}.dob: must be a string or null` };
    const copy = { ...p, dob: p.dob ?? null };
    const checks = {
      documents: null,
      diagnoses: (item, path) => oneOf(item, path, 'certainty', CERTAINTIES) ?? oneOf(item, path, 'status', DIAGNOSIS_STATUSES),
      medications: (item, path) =>
        (typeof item.substance === 'string' ? null : `${path}.substance: must be a string`) ?? oneOf(item, path, 'status', MED_STATUSES),
      allergies: undefined,
      followups: undefined,
      freetext: undefined,
    };
    for (const [key, extra] of Object.entries(checks)) {
      const list = p[key] ?? [];
      if (!Array.isArray(list)) return { ok: false, error: `${at}.${key}: must be an array` };
      if (key === 'documents') {
        copy.documents = list;
        continue;
      }
      for (let j = 0; j < list.length; j += 1) {
        const err = checkItem(list[j], `${at}.${key}[${j}]`, extra);
        if (err) return { ok: false, error: err };
      }
      copy[key] = uniqueIds(list);
    }
    patients.push(copy);
  }
  return { ok: true, value: { patients } };
}
