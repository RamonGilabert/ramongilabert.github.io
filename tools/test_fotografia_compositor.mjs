import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { advanceSpring } from '../public/js/fotografia-motion.js';
import { sampleSpringFrames, createSpringCompositor } from '../public/js/fotografia-compositor.js';

const spring = (value, target, velocity = 0) => ({ value, target, velocity });
const project = ([x, opacity]) => ({ transform: `translate3d(${x.value}px,0,0)`, ...(opacity ? { opacity: opacity.value } : {}) });
const valueAt = frame => Number(frame.transform.match(/\(([^p]+)/)[1]);

// The compositor uses the same analytic trajectory at intervening 120 Hz
// samples, without changing the canonical states or their interruption speed.
for (const damping of [1, .81, .84]) {
  const state = spring(16, 320, -90);
  const original = { ...state };
  const segment = sampleSpringFrames([{ state, frequency: 20, damping }], project);
  assert.deepEqual(state, original);
  assert.equal(segment.settled, true);
  assert.equal(segment.keyframes.at(-1).offset, 1);
  assert.equal(valueAt(segment.keyframes.at(-1)), 320);
  const expected = { ...state };
  for (let index = 1; index < segment.keyframes.length; index++) {
    advanceSpring(expected, 1 / 120, 20, damping);
    assert.ok(Math.abs(valueAt(segment.keyframes[index]) - expected.value) < 1e-10);
  }
  // A 60 Hz controller and 120 Hz keyframes coincide before threshold snap.
  const canonical = { ...state };
  for (let index = 1; index <= 15; index++) {
    advanceSpring(canonical, 1 / 60, 20, damping);
    assert.ok(Math.abs(valueAt(segment.keyframes[index * 2]) - canonical.value) < 1e-9);
  }
}

// Retargeting retains incoming velocity, including an initial movement away
// from the new destination rather than an artificial stop-and-reverse.
{
  const state = spring(0, 1);
  for (let index = 0; index < 8; index++) advanceSpring(state, 1 / 60, 20, .81);
  state.target = 0;
  const initial = { ...state };
  const segment = sampleSpringFrames([{ state, frequency: 20, damping: .81 }], project);
  assert.equal(valueAt(segment.keyframes[0]), initial.value);
  assert.ok(valueAt(segment.keyframes[1]) > initial.value);
  assert.equal(valueAt(segment.keyframes.at(-1)), 0);
  assert.deepEqual(state, initial);
}

// Shade and pull constraints match the controller's zero-velocity clipping.
{
  const x = spring(4, 0, -900), opacity = spring(.9, 1, 50);
  const segment = sampleSpringFrames([
    { state: x, frequency: 20, min: 0 },
    { state: opacity, frequency: 20, damping: .81, min: 0, max: 1 }
  ], project);
  for (const frame of segment.keyframes) {
    assert.ok(valueAt(frame) >= 0);
    assert.ok(frame.opacity >= 0 && frame.opacity <= 1);
  }
  assert.equal(segment.settled, true);
}

const makeElement = () => ({
  calls: [],
  animate(keyframes, options) {
    const animation = { keyframes, options, startTime: null, onfinish: null, cancelled: 0,
      cancel() { this.cancelled++; } };
    this.calls.push(animation);
    return animation;
  }
});

{
  const element = makeElement(), manager = createSpringCompositor();
  const state = spring(0, 1, 2);
  const specs = [{ state, frequency: 20, damping: .81 }];
  const first = manager.update(element, 'geometry:1', specs, project, 500);
  assert.equal(first.startTime, 500);
  assert.equal(first.options.easing, 'linear');
  assert.equal(manager.size, 1);
  advanceSpring(state, 1 / 60, 20, .81);
  assert.equal(manager.update(element, 'geometry:1', specs, project, 516), first);
  assert.equal(element.calls.length, 1, 'Canonical frame updates do not restart the segment.');

  state.target = -1;
  const second = manager.update(element, 'geometry:1', specs, project, 520);
  assert.equal(first.cancelled, 1);
  assert.equal(first.onfinish, null);
  assert.equal(valueAt(second.keyframes[0]), state.value);
  assert.equal(element.calls.length, 2, 'New targets produce a new uninterrupted tail.');
  const third = manager.update(element, 'geometry:2', specs, project, 525);
  assert.equal(second.cancelled, 1, 'Geometry changes invalidate the old projection.');
  third.onfinish();
  assert.equal(manager.size, 0, 'Completed animations release compositor resources.');
  assert.equal(third.cancelled, 1);
  assert.equal(manager.update(element, 'geometry:2', specs, project, 1500), null);
  assert.equal(element.calls.length, 3, 'A completed signature cannot restart on an idle render.');

  manager.remove(element);
  manager.update(element, 'geometry:2', specs, project, 1510);
  assert.equal(element.calls.length, 4, 'Direct-input cancellation allows the same target to restart.');
  manager.clear();
  assert.equal(manager.size, 0);
  assert.equal(element.calls.at(-1).cancelled, 1);
  manager.clear();
}

{
  const manager = createSpringCompositor();
  assert.equal(manager.update({}, 'fallback', [{ state: spring(0, 1) }], project, 0), null);
  const element = makeElement();
  assert.equal(manager.update(element, 'idle', [{ state: spring(1, 1) }], project, 0), null);
  assert.equal(element.calls.length, 0);
  assert.equal(manager.update({ animate() { throw Error('unavailable'); } }, 'failure',
    [{ state: spring(0, 1) }], project, 0), null);
  manager.clear();
}

// Exercise the actual controller projection, including DOMRect's inherited
// coordinates, against its existing inline rendering equations.
const controller = await readFile(new URL('../public/js/fotografia-detail.js', import.meta.url), 'utf8');
const frequencySource = controller.match(/  function frequency\(state\) \{[\s\S]*?\n  \}/)[0];
const compositorSource = controller.match(/  function syncCompositor\(now\) \{[\s\S]*?\n  \}/)[0];
const renderSource = controller.slice(controller.indexOf('  function render(now)'));
const scaleSource = renderSource.match(/    const pullExtent = [^;]+;\n    const pullScale = [^;]+;/)[0];
const projectionSource = renderSource.match(/      const travel = index === origin.index[\s\S]*?      const offset = [^;]+;/)[0];
const elementTransform = renderSource.match(/      panel.element.style.transform = [^;]+;/)[0];
const printTransform = renderSource.match(/      panel.print.style.transform = [^;]+;/)[0];

function scenario(closing = false, touch = true) {
  const rect = Object.create(Object.fromEntries(Object.entries({ left: 25, top: 180, width: 145, height: 95 })
    .map(([name, value]) => [name, value])));
  assert.deepEqual(Object.keys(rect), [], 'Match DOMRect coordinates inherited from its prototype.');
  const panel = { width: 340, centerY: 390,
    print: Object.assign(makeElement(), { style: {} }), element: Object.assign(makeElement(), { style: {} }) };
  const scope = {
    reducedMotion: { matches: false }, touchInput: { matches: touch },
    pointer: null, nativeScroll: false, wheelDragging: false, wheelPulling: false,
    revealStarted: -1, coverStarted: -1, closing, returning: closing,
    width: 390, height: 844, stride: 414, panel, index: 2,
    position: spring(2, 2), zoom: closing ? spring(.83, 0, -1) : spring(0, 1),
    press: spring(1, 1), y: closing ? spring(110, 0, -140) : spring(0, 0),
    pullX: closing ? spring(-60, 0, 90) : spring(0, 0),
    fade: spring(1, 1), shade: spring(1, 1), ink: spring(0, 0), caption: spring(0, 0),
    origin: { index: 2, rect }, panels: new Map([[2, panel]]),
    openingPanel: closing ? null : { panel }, returnPanel: closing ? { panel } : null,
    clamp: (value, min, max) => Math.max(min, Math.min(max, value)), compositor: createSpringCompositor()
  };
  scope.clearCompositor = () => scope.compositor.clear();
  vm.createContext(scope);
  vm.runInContext(frequencySource + '\n' + compositorSource, scope);
  return scope;
}

const transformNumbers = transform => [...transform.matchAll(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi)]
  .map(match => Number(match[0]));
function assertTransform(actual, expected) {
  assert.ok(!actual.includes('NaN'), 'Prototype geometry produces a finite transform.');
  const a = transformNumbers(actual), b = transformNumbers(expected);
  assert.equal(a.length, b.length);
  a.forEach((value, index) => assert.ok(Math.abs(value - b[index]) < 1e-8, `${actual} differs from ${expected}`));
}

for (const closing of [false, true]) {
  for (const touch of [false, true]) {
    for (const refreshRate of [60, 120]) {
      const scope = scenario(closing, touch);
      const projections = new Map();
      scope.compositor = { update(element, key, specifications, project) {
        projections.set(element, sampleSpringFrames(specifications, project));
      }, clear() {} };
      scope.syncCompositor(1000);
      for (let frame = 0; frame <= refreshRate / 5; frame++) {
        if (frame) for (const state of [scope.zoom, scope.press, scope.y, scope.pullX]) {
          const rebound = touch && (state === scope.zoom || closing && (state === scope.y || state === scope.pullX));
          advanceSpring(state, 1 / refreshRate, scope.frequency(state), rebound ? (closing ? .84 : .81) : 1);
          if (state === scope.y && !closing && state.value < 0) { state.value = 0; state.velocity = 0; }
        }
        vm.runInContext('{' + scaleSource + projectionSource + elementTransform + printTransform + '}', scope);
        for (const element of [scope.panel.print, scope.panel.element]) {
          const segment = projections.get(element);
          const sample = segment.keyframes[Math.min(segment.keyframes.length - 1, frame * 120 / refreshRate)];
          assertTransform(sample.transform, element.style.transform);
        }
      }
    }
  }
}

// Established finger/native ownership and dynamic reveal paths must cancel
// an already-active effect immediately, leaving the inline frame in control.
for (const disable of [
  scope => { scope.reducedMotion.matches = true; },
  scope => { scope.pointer = { axis: 'y' }; },
  scope => { scope.nativeScroll = true; },
  scope => { scope.wheelDragging = true; },
  scope => { scope.wheelPulling = true; },
  scope => { scope.revealStarted = 0; },
  scope => { scope.coverStarted = 0; },
  scope => { scope.position.value = 2.2; },
  scope => { scope.origin.index = 3; },
  scope => { scope.panels.clear(); }
]) {
  const scope = scenario();
  scope.syncCompositor(1000);
  assert.equal(scope.compositor.size, 1);
  disable(scope);
  scope.syncCompositor(1016);
  assert.equal(scope.compositor.size, 0);
  assert.equal(scope.panel.print.calls[0].cancelled, 1);
}

console.log('Photography compositor trajectory, controller projections, retargeting, fallback and lifecycle checks passed.');
