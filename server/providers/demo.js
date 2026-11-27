import { readFileSync } from 'node:fs';

const fixture = JSON.parse(readFileSync(new URL('../../fixtures/demo-extraction.json', import.meta.url), 'utf8'));

export function createDemoProvider() {
  return { name: 'demo', extract: async () => structuredClone(fixture) };
}
