import { ExtractionQueue } from './extractionQueue.js';

const page = (n) => ({ mediaType: 'image/jpeg', data: `D${n}` });
const src = { page: 1, bbox: null, handwritten: false };
const patient = (name, dob, n) => ({
  id: 'p1', name, dob, documents: [], diagnoses: [], allergies: [], followups: [], freetext: [],
  medications: [{ id: 'm1', text: `m${n}`, substance: `Med${n}`, strength: null, scheduleRaw: null, status: 'unchanged', change: null, note: null, source: src, confidence: 0.9 }],
});

/** extract() that records calls and lets the test finish each call by hand. */
function controlled() {
  const calls = [];
  let running = 0;
  let maxRunning = 0;
  const extract = (images, opts) => new Promise((resolve, reject) => {
    running += 1;
    maxRunning = Math.max(maxRunning, running);
    calls.push({ images, opts, resolve: (v) => { running -= 1; resolve(v); }, reject: (e) => { running -= 1; reject(e); } });
  });
  return { extract, calls, max: () => maxRunning };
}
const ok = (n) => ({ patients: [patient('Walter Brunnhuber', '1946-02-07', n)], provider: 'azure' });
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('ExtractionQueue', () => {
  it('sends a batch of 3 as soon as 3 pages are added, with offsets, and the remainder on flush', async () => {
    const { extract, calls } = controlled();
    const q = new ExtractionQueue({ extract, batchSize: 3, concurrency: 5 });
    for (let i = 0; i < 7; i += 1) q.add(page(i));
    await tick();
    expect(calls.map((c) => [c.images.length, c.opts.pageOffset])).toEqual([[3, 0], [3, 3]]);
    expect(q.unsentCount()).toBe(1);
    q.flush();
    await tick();
    expect(calls.map((c) => [c.images.length, c.opts.pageOffset])).toEqual([[3, 0], [3, 3], [1, 6]]);
    expect(calls[0].images[0]).toEqual({ mediaType: 'image/jpeg', data: 'D0' });
  });

  it('never runs more batches at once than the concurrency limit', async () => {
    const { extract, calls, max } = controlled();
    const q = new ExtractionQueue({ extract, batchSize: 1, concurrency: 2 });
    for (let i = 0; i < 5; i += 1) q.add(page(i));
    await tick();
    expect(calls).toHaveLength(2);
    calls[0].resolve(ok(0));
    await tick();
    expect(calls).toHaveLength(3);
    expect(max()).toBe(2);
  });

  it('removeUnsent removes only pages that have not been sent', async () => {
    const { extract } = controlled();
    const q = new ExtractionQueue({ extract, batchSize: 3 });
    for (let i = 0; i < 4; i += 1) q.add(page(i));
    await tick();
    expect(q.removeUnsent(0)).toBe(false);
    expect(q.removeUnsent(3)).toBe(true);
    expect(q.unsentCount()).toBe(0);
    expect(q.state().added).toBe(3);
  });

  it('result() flushes, merges the same patient across batches and returns the provider', async () => {
    const { extract, calls } = controlled();
    const q = new ExtractionQueue({ extract, batchSize: 2 });
    for (let i = 0; i < 3; i += 1) q.add(page(i));
    const result = q.result();
    await tick();
    expect(calls).toHaveLength(2);
    calls[1].resolve(ok(2));
    calls[0].resolve(ok(0));
    const { patients, provider } = await result;
    expect(provider).toBe('azure');
    expect(patients).toHaveLength(1);
    expect(patients[0].medications.map((m) => m.substance)).toEqual(['Med0', 'Med2']);
  });

  it('a failed batch shows failed, result() rejects, retryFailed() re-runs it and result() then resolves', async () => {
    const { extract, calls } = controlled();
    const q = new ExtractionQueue({ extract, batchSize: 1 });
    q.add(page(0));
    const first = q.result();
    await tick();
    calls[0].reject(new Error('Rate limit'));
    await expect(first).rejects.toThrow('Rate limit');
    expect(q.state().batches[0]).toMatchObject({ status: 'failed', error: 'Rate limit' });
    q.retryFailed();
    const second = q.result();
    await tick();
    expect(calls).toHaveLength(2);
    expect(calls[1].images[0].data).toBe('D0');
    calls[1].resolve(ok(0));
    expect((await second).patients).toHaveLength(1);
  });

  it('with no pages result() resolves to no patients', async () => {
    const q = new ExtractionQueue({ extract: vi.fn() });
    expect(await q.result()).toEqual({ patients: [], provider: null });
  });

  it('onChange fires on changes and the unsubscribe stops it', async () => {
    const { extract } = controlled();
    const q = new ExtractionQueue({ extract, batchSize: 3 });
    const seen = vi.fn();
    const off = q.onChange(seen);
    q.add(page(0));
    expect(seen).toHaveBeenCalled();
    off();
    seen.mockClear();
    q.add(page(1));
    expect(seen).not.toHaveBeenCalled();
  });

  it('state reports added, sent and per-batch status', async () => {
    const { extract, calls } = controlled();
    const q = new ExtractionQueue({ extract, batchSize: 2 });
    q.add(page(0)); q.add(page(1)); q.add(page(2));
    await tick();
    expect(q.state()).toMatchObject({ added: 3, sent: 2, batches: [{ offset: 0, size: 2, status: 'running' }] });
    calls[0].resolve(ok(0));
    await tick();
    expect(q.state().batches[0].status).toBe('done');
  });
});
