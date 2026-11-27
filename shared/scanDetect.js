// Decides when a live camera view holds a new, steady, readable page. Pure code: no DOM, no timers.
// Frames are small greyscale thumbnails (Uint8Array, row by row). Thresholds are starting values to
// tune on a real iPhone.

export function meanAbsDiff(a, b) {
  if (a.length !== b.length || a.length === 0) return 255;
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}

/** Standard deviation of the pixel values: 0 for a blank view. */
export function contrast(grey) {
  if (grey.length === 0) return 0;
  let sum = 0;
  for (const v of grey) sum += v;
  const mean = sum / grey.length;
  let sq = 0;
  for (const v of grey) sq += (v - mean) ** 2;
  return Math.sqrt(sq / grey.length);
}

/** Variance of a 4-neighbour Laplacian: high for crisp edges, near 0 for blur. */
export function sharpness(grey, width, height) {
  if (width < 3 || height < 3) return 0;
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      const lap = 4 * grey[i] - grey[i - 1] - grey[i + 1] - grey[i - width] - grey[i + width];
      sum += lap;
      sumSq += lap * lap;
      n += 1;
    }
  }
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

export class ScanDetector {
  #opts;
  #prev = null;
  #prevT = 0;
  #stableSince = null;
  #lastCaptured = null;
  #captures = 0;
  #idleFrom = null;
  #idleFired = false;

  constructor(options = {}) {
    this.#opts = {
      stableMs: 900,
      motionThreshold: 6,
      newPageThreshold: 12,
      minSharpness: 40,
      minContrast: 20,
      idleMs: 10000,
      ...options,
    };
  }

  /** @returns {{event: 'capture'|'idle'|null}} */
  feed({ t, grey, width, height }) {
    const o = this.#opts;
    if (this.#prev && meanAbsDiff(grey, this.#prev) < o.motionThreshold) {
      if (this.#stableSince === null) this.#stableSince = this.#prevT;
    } else {
      this.#stableSince = null;
    }
    this.#prev = grey;
    this.#prevT = t;

    const steady = this.#stableSince !== null && t - this.#stableSince >= o.stableMs;
    const isNewPage = this.#lastCaptured === null || meanAbsDiff(grey, this.#lastCaptured) >= o.newPageThreshold;
    if (steady && isNewPage && sharpness(grey, width, height) >= o.minSharpness && contrast(grey) >= o.minContrast) {
      this.markCaptured({ t, grey });
      return { event: 'capture' };
    }

    if (this.#captures > 0 && !this.#idleFired && this.#idleFrom !== null && t - this.#idleFrom >= o.idleMs) {
      this.#idleFired = true;
      return { event: 'idle' };
    }
    return { event: null };
  }

  /** Call after any capture (also a manual one) so the same page is not captured again. */
  markCaptured({ t, grey }) {
    this.#lastCaptured = Uint8Array.from(grey);
    this.#captures += 1;
    this.#idleFrom = t;
    this.#idleFired = false;
  }

  /** The doctor chose "Keep scanning": start the idle timer again. */
  dismissIdle(t) {
    this.#idleFrom = t;
    this.#idleFired = false;
  }

  reset() {
    this.#prev = null;
    this.#prevT = 0;
    this.#stableSince = null;
    this.#lastCaptured = null;
    this.#captures = 0;
    this.#idleFrom = null;
    this.#idleFired = false;
  }
}
