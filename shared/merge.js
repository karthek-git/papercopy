import { groupPatients } from './rules.js';

/** Combines the results of several extraction batches into one patient list (ids p1, p2, ...). */
export function mergeBatches(results) {
  const all = results.flatMap((r) => r.patients ?? []);
  return groupPatients(all).map((p, i) => ({ ...p, id: `p${i + 1}` }));
}
