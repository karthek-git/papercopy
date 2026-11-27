import express from 'express';

const TYPE = /^[A-Za-z]+$/;

/** In-memory FHIR stand-in for the demo. Fake data only; nothing is persisted. */
export function createMockFhir() {
  let store = new Map();
  const router = express.Router();

  const dump = () => Object.fromEntries([...store].map(([type, list]) => [type, list]));

  router.get('/_dump', (_req, res) => res.json(dump()));

  router.delete('/', (_req, res) => {
    store = new Map();
    res.status(204).end();
  });

  router.post('/', (req, res) => {
    const body = req.body;
    const entries = body?.resourceType === 'Bundle' && Array.isArray(body.entry) ? body.entry : null;
    if (!entries || entries.some((e) => typeof e?.resource?.resourceType !== 'string' || !TYPE.test(e.resource.resourceType))) {
      res.status(400).json({ error: 'Expected a FHIR Bundle whose entries each hold a resource with a resourceType' });
      return;
    }
    const refs = new Map();
    const staged = entries.map((e) => {
      const id = globalThis.crypto.randomUUID();
      if (e.fullUrl) refs.set(e.fullUrl, `${e.resource.resourceType}/${id}`);
      return { ...e.resource, id };
    });
    let text = JSON.stringify(staged);
    for (const [url, ref] of refs) text = text.split(JSON.stringify(url)).join(JSON.stringify(ref));
    const resources = JSON.parse(text);
    for (const r of resources) {
      if (!store.has(r.resourceType)) store.set(r.resourceType, []);
      store.get(r.resourceType).push(r);
    }
    res.json({
      resourceType: 'Bundle',
      type: 'transaction-response',
      entry: resources.map((r) => ({ response: { status: '201 Created', location: `${r.resourceType}/${r.id}` }, resource: r })),
    });
  });

  router.get('/:type', (req, res) => {
    if (!TYPE.test(req.params.type)) {
      res.status(400).json({ error: 'Invalid resource type' });
      return;
    }
    const list = store.get(req.params.type) ?? [];
    res.json({ resourceType: 'Bundle', type: 'searchset', total: list.length, entry: list.map((resource) => ({ resource })) });
  });

  return { router, reset: () => { store = new Map(); } };
}
