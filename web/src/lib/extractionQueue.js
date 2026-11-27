import { t } from '@shared/i18n.js';
import { mergeBatches } from '@shared/merge.js';

/**
 * Sends scanned pages for extraction in small batches while the doctor keeps scanning.
 * Pages are sent in order; each batch carries its page offset so page numbers stay global.
 */
export class ExtractionQueue {
  #extract;
  #batchSize;
  #concurrency;
  #pages = []; // {mediaType, data, ...extra}
  #sentCount = 0;
  #batches = []; // {offset, size, images, status, error, result}
  #listeners = new Set();

  constructor({ extract, batchSize = 3, concurrency = 2 }) {
    this.#extract = extract;
    this.#batchSize = batchSize;
    this.#concurrency = concurrency;
  }

  add(page) {
    this.#pages.push(page);
    while (this.#pages.length - this.#sentCount >= this.#batchSize) this.#cut(this.#batchSize);
    this.#pump();
    this.#notify();
  }

  flush() {
    const rest = this.#pages.length - this.#sentCount;
    if (rest > 0) this.#cut(rest);
    this.#pump();
    this.#notify();
  }

  unsentCount() {
    return this.#pages.length - this.#sentCount;
  }

  /** Removes a page that has not been sent yet. Returns false for sent or unknown pages. */
  removeUnsent(index) {
    if (!Number.isInteger(index) || index < this.#sentCount || index >= this.#pages.length) return false;
    this.#pages.splice(index, 1);
    this.#notify();
    return true;
  }

  retryFailed() {
    for (const batch of this.#batches) {
      if (batch.status === 'failed') {
        batch.status = 'pending';
        batch.error = undefined;
      }
    }
    this.#pump();
    this.#notify();
  }

  state() {
    return {
      added: this.#pages.length,
      sent: this.#sentCount,
      batches: this.#batches.map(({ offset, size, status, error }) => ({ offset, size, status, ...(error ? { error } : {}) })),
    };
  }

  onChange(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Flushes, waits for every batch, then resolves with the merged patients (rejects if a batch failed). */
  async result() {
    this.flush();
    await this.#idle();
    const failed = this.#batches.find((b) => b.status === 'failed');
    if (failed) throw new Error(failed.error || t('err.batchFailed'));
    const done = this.#batches.filter((b) => b.status === 'done').sort((a, b) => a.offset - b.offset);
    return { patients: mergeBatches(done.map((b) => b.result)), provider: done[0]?.result.provider ?? null };
  }

  // --- internals ---

  #cut(size) {
    const offset = this.#sentCount;
    const images = this.#pages.slice(offset, offset + size).map(({ mediaType, data }) => ({ mediaType, data }));
    this.#batches.push({ offset, size, images, status: 'pending' });
    this.#sentCount += size;
  }

  #running() {
    return this.#batches.filter((b) => b.status === 'running').length;
  }

  #pump() {
    for (const batch of this.#batches) {
      if (this.#running() >= this.#concurrency) return;
      if (batch.status !== 'pending') continue;
      batch.status = 'running';
      this.#extract(batch.images, { pageOffset: batch.offset }).then(
        (result) => {
          batch.status = 'done';
          batch.result = result;
          batch.images = null;
          this.#pump();
          this.#notify();
        },
        (error) => {
          batch.status = 'failed';
          batch.error = error?.message ?? String(error);
          this.#pump();
          this.#notify();
        },
      );
    }
  }

  #idle() {
    const busy = () => this.#batches.some((b) => b.status === 'pending' || b.status === 'running');
    if (!busy()) return Promise.resolve();
    return new Promise((resolve) => {
      const off = this.onChange(() => {
        if (!busy()) {
          off();
          resolve();
        }
      });
    });
  }

  #notify() {
    for (const listener of this.#listeners) listener(this.state());
  }
}
