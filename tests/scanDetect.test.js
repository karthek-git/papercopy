import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ScanDetector, meanAbsDiff, sharpness, contrast } from '../shared/scanDetect.js';

const W = 32;
const H = 32;
let seed = 12345;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

const make = (fn) => Uint8Array.from({ length: W * H }, (_, i) => fn(i % W, Math.floor(i / W)));
const pageA = () => make((x, y) => (((y >> 1) & 1) ? 210 : 40));   // sharp horizontal stripes
const pageB = () => make((x) => (((x >> 1) & 1) ? 210 : 40));      // sharp vertical stripes
const blurry = () => make((x) => x * 8);                            // smooth gradient: contrast but no sharp edges
const blank = () => make(() => 128);
const noisy = (grey) => grey.map((v) => Math.max(0, Math.min(255, v + Math.round(rnd() * 2 - 1)))); // +-1 sensor noise
const chaos = () => make(() => Math.floor(rnd() * 256));            // different every frame = moving camera

/** Feeds frames every 150 ms from t0 up to (excluding) t1 and returns the events with their time. */
function run(detector, frameFn, t0, t1, step = 150) {
  const events = [];
  for (let t = t0; t < t1; t += step) {
    const { event } = detector.feed({ t, grey: frameFn(), width: W, height: H });
    if (event) events.push({ t, event });
  }
  return events;
}

test('meanAbsDiff, contrast and sharpness behave on simple inputs', () => {
  assert.equal(meanAbsDiff(blank(), blank()), 0);
  assert.ok(meanAbsDiff(pageA(), pageB()) > 50);
  assert.equal(contrast(blank()), 0);
  assert.ok(contrast(pageA()) > 60);
  assert.ok(sharpness(pageA(), W, H) > 40);
  assert.ok(sharpness(blurry(), W, H) < 5);
  assert.equal(sharpness(blank(), W, H), 0);
});

test('a page held still is captured once, after the stable time', () => {
  const d = new ScanDetector();
  const events = run(d, () => noisy(pageA()), 0, 5000);
  assert.deepEqual(events.map((e) => e.event), ['capture']);
  assert.ok(events[0].t >= 900 && events[0].t <= 1200, `captured at ${events[0].t}`);
});

test('a moving camera never captures', () => {
  const d = new ScanDetector();
  assert.deepEqual(run(d, chaos, 0, 4000), []);
});

test('a blurry stable frame and a blank stable frame are not captured', () => {
  assert.deepEqual(run(new ScanDetector(), () => noisy(blurry()), 0, 4000), []);
  assert.deepEqual(run(new ScanDetector(), () => noisy(blank()), 0, 4000), []);
});

test('the same page held for a long time does not capture twice', () => {
  const d = new ScanDetector();
  const events = run(d, () => noisy(pageA()), 0, 9000).filter((e) => e.event === 'capture');
  assert.equal(events.length, 1);
});

test('swapping to a different page captures again once it is stable', () => {
  const d = new ScanDetector();
  run(d, () => noisy(pageA()), 0, 2000);
  run(d, chaos, 2000, 2600); // page being flipped
  const events = run(d, () => noisy(pageB()), 2600, 5000).filter((e) => e.event === 'capture');
  assert.equal(events.length, 1);
  assert.ok(events[0].t >= 2600 + 900, `second capture at ${events[0].t}`);
});

test('idle fires once, 10 s after the last capture, and again only after dismissIdle', () => {
  const d = new ScanDetector();
  const first = run(d, () => noisy(pageA()), 0, 1500);
  const captureT = first.find((e) => e.event === 'capture').t;
  const quiet = run(d, () => noisy(pageA()), 1500, 30000).filter((e) => e.event === 'idle');
  assert.equal(quiet.length, 1);
  assert.ok(quiet[0].t >= captureT + 10000 && quiet[0].t < captureT + 10000 + 300, `idle at ${quiet[0].t}`);
  d.dismissIdle(30000);
  const again = run(d, () => noisy(pageA()), 30000, 45000).filter((e) => e.event === 'idle');
  assert.equal(again.length, 1);
  assert.ok(again[0].t >= 40000 && again[0].t < 40300, `second idle at ${again[0].t}`);
});

test('there is no idle before the first capture', () => {
  assert.deepEqual(run(new ScanDetector(), chaos, 0, 30000), []);
  assert.deepEqual(run(new ScanDetector(), () => noisy(blank()), 0, 30000), []);
});

test('a new capture restarts the idle timer', () => {
  const d = new ScanDetector();
  run(d, () => noisy(pageA()), 0, 1500);
  run(d, chaos, 1500, 2100);
  const events = run(d, () => noisy(pageB()), 2100, 9000);
  assert.deepEqual(events.map((e) => e.event), ['capture']);
});

test('markCaptured for a manual capture suppresses an immediate auto-capture of the same page', () => {
  const d = new ScanDetector();
  d.markCaptured({ t: 100, grey: pageA(), width: W, height: H });
  assert.deepEqual(run(d, () => noisy(pageA()), 150, 5000), []);
});

test('reset forgets the last capture', () => {
  const d = new ScanDetector();
  run(d, () => noisy(pageA()), 0, 1500);
  d.reset();
  const events = run(d, () => noisy(pageA()), 2000, 4000).filter((e) => e.event === 'capture');
  assert.equal(events.length, 1);
});
