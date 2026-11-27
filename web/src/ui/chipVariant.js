/** Chip colour by meaning: medication/diagnosis status words map to M3 container roles. */
export function chipVariant(label) {
  const text = String(label).toLowerCase();
  if (text === 'stopped' || text === 'excluded') return 'error';
  if (text === 'paused' || text === 'suspected') return 'warning';
  if (text === 'new' || text === 'changed' || text.includes('→')) return 'primary';
  if (text === 'temporary') return 'secondary';
  return 'neutral';
}
