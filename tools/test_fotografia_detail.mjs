import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const source = await fs.readFile(new URL('../public/js/fotografia-detail.js', import.meta.url), 'utf8');
const resume = source.match(/  function resumeClosing\(freshInput = false\) \{[\s\S]*?\n  \}/)?.[0];
const pointerDown = source.match(/  stage.addEventListener\('pointerdown', function\(event\) \{[\s\S]*?\n  \}\);/)?.[0];
assert.ok(resume && pointerDown);

const spring = (value, velocity = 0) => ({ value, velocity, target: 0 });
const context = {
  closing: true, returning: true, closeCanInterrupt: false,
  performance: { now: () => 250 }, exposureProgress: () => .8,
  exposureRed: 1, closingTintAt: () => .4, frozenProgress: .7, closingStarted: 100,
  revealStarted: -1, coverStarted: -1, pointer: null, selected: 0,
  photographs: [{}], position: spring(0), zoom: spring(.4, -.6), y: spring(80, -120),
  shade: spring(.3), press: spring(.99), fade: spring(1),
  dialog: { open: true },
  panels: new Map([[0, { print: { getBoundingClientRect: () => ({ left: 24, right: 340, top: 200, bottom: 500 }) } }]]),
  clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
  cancelReturnedCaption() {}, select() {}, wake() {}, settleWheel() {}, stopScroll() {},
  trackpad: { reset() {} },
  stage: { addEventListener(type, callback) { context.pointerDown = callback; }, setPointerCapture() {} },
  beginGesture() { context.pointer = { background: null }; }
};
vm.createContext(context);
vm.runInContext(resume + '\nthis.resume = resumeClosing;\n' + pointerDown, context);

assert.equal(context.resume(), false, 'An inertial tail cannot reopen an explicit close.');
assert.equal(context.closing, true);
context.pointerDown({ target: { closest: () => null }, isPrimary: true, button: 0,
  clientX: 120, clientY: 350, timeStamp: 250, pointerId: 1, pointerType: 'touch', preventDefault() {} });
assert.equal(context.closing, false, 'A fresh touch immediately interrupts even an explicit close.');
assert.equal(context.returning, false);
assert.equal(context.zoom.value, .4, 'The image continues from its current visible scale.');
assert.equal(context.zoom.velocity, -.6, 'Interruption retains the existing spring velocity.');
assert.equal(context.y.value, 80);
assert.equal(context.zoom.target, 1);
assert.equal(context.shade.target, 1);
assert.equal(context.pointer.background, false);
console.log('Detail checks passed: fresh touch interrupts closing while inertial tails remain blocked.');
