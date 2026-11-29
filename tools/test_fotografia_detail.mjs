import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { advanceSpring } from '../public/js/fotografia-motion.js';

const source = await fs.readFile(new URL('../public/js/fotografia-detail.js', import.meta.url), 'utf8');
const resume = source.match(/  function resumeClosing\(freshInput = false\) \{[\s\S]*?\n  \}/)?.[0];
const pointerDown = source.match(/  stage.addEventListener\('pointerdown', function\(event\) \{[\s\S]*?\n  \}\);/)?.[0];
const hitTest = source.match(/  function galleryPhotoAt\(x, y\) \{[\s\S]*?\n  \}/)?.[0];
const openSource = source.match(/  async function open\(index, options = \{\}\) \{[\s\S]*?\n  \}/)?.[0];
assert.ok(resume && pointerDown && hitTest && openSource);

const spring = (value, velocity = 0) => ({ value, velocity, target: 0 });
const context = {
  closing: true, returning: true, closeCanInterrupt: false,
  performance: { now: () => 250 }, exposureProgress: () => .8,
  exposureRed: 1, closingTintAt: () => .4, frozenProgress: .7, closingStarted: 100,
  revealStarted: -1, coverStarted: -1, pointer: null, selected: 0, opening: false,
  photographs: [
    { image: { getBoundingClientRect: () => ({ left: 24, right: 340, top: 200, bottom: 500 }) } },
    { image: { getBoundingClientRect: () => ({ left: 100, right: 340, top: 600, bottom: 800 }) } }
  ], position: spring(0), zoom: spring(.4, -.6), y: spring(80, -120),
  shade: spring(.3), press: spring(.99), fade: spring(1),
  dialog: { open: true },
  panels: new Map([[0, { print: { getBoundingClientRect: () => ({ left: 24, right: 340, top: 200, bottom: 500 }) } }]]),
  clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
  holdReturnedCaption() {}, select() {}, wake() {}, settleWheel() {}, stopScroll() {},
  trackpad: { reset() {} },
  stage: { addEventListener(type, callback) { context.pointerDown = callback; }, setPointerCapture() {} },
  beginGesture() { context.pointer = { background: null }; },
  open(index) { context.opened = index; }
};
vm.createContext(context);
vm.runInContext(resume + '\nthis.resume = resumeClosing;\n' + hitTest + '\n' + pointerDown, context);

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

// A different visible thumbnail receives the new tap instead of resuming the
// old image's closing animation, even though the modal is still on top.
context.closing = true;
context.pointer = null;
context.pointerDown({ target: { closest: () => null }, isPrimary: true, button: 0,
  clientX: 180, clientY: 650, timeStamp: 300, pointerId: 2, pointerType: 'touch', preventDefault() {} });
assert.equal(context.opened, 1);
assert.equal(context.pointer, null, 'A new photo tap does not begin a gesture on the old photo.');

// Exercise the real async opener. The most recent tap wins even when decodes
// finish out of order, and the backdrop keeps its current opacity and velocity.
const pending = new Map();
const simpleElement = () => ({ classList: { add() {}, remove() {} }, style: { setProperty() {} }, setAttribute() {}, removeAttribute() {} });
const openingContext = {
  dialog: { open: true, dataset: {}, showModal() { throw new Error('Already open modal must be reused.'); } },
  closing: true, opening: false, openVersion: 0, frame: 12, reducedMotion: { matches: false },
  photographs: Array.from({ length: 3 }, (_, i) => ({ print: simpleElement(),
    image: { getBoundingClientRect: () => ({ left: 24 + i, top: 200 + i * 200, width: 250, height: 180 }) } })),
  position: spring(0), zoom: spring(.4, -.6), y: spring(80, -120), shade: spring(.35, -.2),
  press: spring(1), fade: spring(1), ink: spring(0), caption: spring(0),
  settings: { effect: 'page' }, openingEffect: 'detail', gallery: {}, panels: new Map([[1, {}], [2, {}]]),
  performance: { now: () => 350 },
  getComputedStyle: () => ({ opacity: '0', filter: 'none' }),
  document: { activeElement: null, documentElement: simpleElement() },
  stage: { classList: { remove() {} }, focus() {} },
  wheelSwipe: { reset() {} }, trackpad: { reset() {} }, wheelGuard: false, background: 'white',
  cancelAnimationFrame() {}, clearOpeningTint() {}, releaseOpening() {},
  handoff() { openingContext.handoffs = (openingContext.handoffs || 0) + 1; }, beforeOpen() {}, cancelReturnedCaption() {},
  load(index) { return new Promise(resolve => pending.set(index, resolve)); },
  reset(state, value) { state.value = state.target = value; state.velocity = 0; },
  reveal() {}, describe() {}, measure() {}, fadeOpeningTint() {}, wake() {},
  render() { openingContext.rendered = openingContext.position.value; }
};
vm.createContext(openingContext);
vm.runInContext(openSource + '\nthis.openPhoto = open;', openingContext);
const firstTap = openingContext.openPhoto(1, { keyboard: false });
const laterTap = openingContext.openPhoto(2, { keyboard: false });
assert.equal(openingContext.handoffs, undefined, 'Keep the old print visible until the new image is ready.');
assert.equal(openingContext.openingEffect, 'detail', 'Pending decoding does not change the old image effect.');
pending.get(2)({});
await laterTap;
pending.get(1)({});
await firstTap;
assert.equal(openingContext.rendered, 2);
assert.equal(openingContext.origin.index, 2);
assert.equal(openingContext.origin.rect.top, 600, 'The new image starts from its own thumbnail.');
assert.equal(openingContext.shade.value, .35);
assert.equal(openingContext.shade.velocity, -.2);
assert.equal(openingContext.shade.target, 1);
assert.equal(openingContext.closing, false);
assert.equal(openingContext.opening, false);
assert.equal(openingContext.openingEffect, 'page');
assert.equal(openingContext.handoffs, 1, 'Only the winning tap replaces the old print.');

// Return starts on the first closing frame, rather than after dialog.close().
function captionElement() {
  const classes = new Set();
  return { style: {}, classList: { add(name) { classes.add(name); },
    remove(name) { classes.delete(name); }, contains(name) { return classes.has(name); } } };
}
const captionSources = ['holdReturnedCaption', 'revealReturnedCaption', 'releaseReturnedCaption',
  'positionReturnedCaption', 'handoff'].map(name => {
  const body = source.match(new RegExp('  function ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}'))?.[0];
  assert.ok(body, name);
  return body;
}).join('\n');
openingContext.photographs.forEach(photo => { photo.caption = captionElement(); photo.ratio = .75; });
openingContext.returnedCaption = null;
openingContext.restoreSource = () => {};
vm.runInContext(captionSources, openingContext);
openingContext.holdReturnedCaption(0);
const firstCaption = openingContext.photographs[0].caption;
assert.equal(firstCaption.classList.contains('is-detail-caption'), true);
openingContext.origin = { index: 0, rect: { bottom: 488 } };
openingContext.closing = false;
openingContext.returning = false;
openingContext.y.value = 150;
openingContext.positionReturnedCaption({ centerY: 400, width: 342 }, .95, 0);
assert.equal(firstCaption.classList.contains('is-detail-caption'), true, 'An unfinished pull keeps its own gallery title hidden.');
openingContext.closing = openingContext.returning = true;
openingContext.positionReturnedCaption({ centerY: 400, width: 342 }, .95, 0);
assert.equal(firstCaption.classList.contains('is-detail-caption'), false, 'The committed return starts the fade immediately.');
const expectedBottom = 400 + 150 + 342 * .75 * .95 / 2;
assert.equal(488 + Number(firstCaption.style.translate.split(' ')[1].replace('px', '')), expectedBottom,
  'The title stays below the returning image instead of being clipped by its bottom edge.');
openingContext.y.value = 0;
openingContext.positionReturnedCaption({ centerY: 400, width: 342 }, 1, -40.25);
assert.equal(firstCaption.style.translate, '0 0px', 'The caption lands in its original place with the photo.');

// The actual async opener cannot cancel or restart the previous CSS fade.
const replacement = openingContext.openPhoto(1, { keyboard: false });
pending.get(1)({});
await replacement;
assert.equal(firstCaption.classList.contains('is-detail-caption'), false);
assert.equal(firstCaption.style.translate, '');
openingContext.holdReturnedCaption(1);
assert.equal(firstCaption.classList.contains('is-detail-caption'), false);
openingContext.holdReturnedCaption(0);
assert.equal(firstCaption.classList.contains('is-detail-caption'), true, 'Reopening holds the title without capturing a partial opacity.');
openingContext.handoff();
openingContext.handoff();
assert.equal(firstCaption.classList.contains('is-detail-caption'), false);
assert.equal(openingContext.returnedCaption, null, 'A queued close cannot restart the fade.');

const selectSource = source.match(/  function select\(index\) \{[\s\S]*?\n  \}/)?.[0];
const tickSource = source.match(/  function tick\(now\) \{[\s\S]*?\n  \}/)?.[0];
assert.ok(selectSource && tickSource);
const captionContext = {
  photographs: Array.from({ length: 2 }, (_, i) => ({ print: { style: {} }, image: { alt: 'Photo ' + i },
    caption: captionElement(), ratio: .75 })),
  panels: new Map([0, 1].map(i => [i, { image: { complete: true, naturalWidth: 300 } }])),
  selected: -1, source: null, status: {}, dialog: { open: true, close() { captionContext.closed = true; } },
  openingEffect: 'page', closing: false, returning: true, exposureIndex: 1, returnedCaption: null,
  position: spring(1), zoom: spring(.04), y: spring(1), shade: spring(.2), fade: spring(1),
  ink: spring(0), caption: spring(0), described: 1, states: [],
  pointer: null, wheelDragging: false, frame: 0, previousTime: 0, height: 844,
  coverStarted: -1, revealStarted: -1, reducedMotion: { matches: false },
  window: { dispatchEvent() {} }, CustomEvent: class {},
  clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
  restoreSource() { if (captionContext.source) captionContext.source.style.visibility = ''; captionContext.source = null; },
  origin: { index: 1, rect: { bottom: 488 } },
  render() { captionContext.positionReturnedCaption({ centerY: 400, width: 342 }, 1, 0); },
  releaseOpening() {}, restoreFocus() {}, requestAnimationFrame() { return 1; }
};
captionContext.position.target = 1;
vm.createContext(captionContext);
vm.runInContext(captionSources + '\n' + selectSource + '\n' + tickSource + '\nthis.selectPhoto = select; this.step = tick;', captionContext);
captionContext.selectPhoto(0);
assert.equal(captionContext.photographs[0].caption.classList.contains('is-detail-caption'), true);
captionContext.selectPhoto(1);
assert.equal(captionContext.photographs[1].caption.classList.contains('is-detail-caption'), true);
assert.equal(captionContext.photographs[0].print.style.visibility, '');
captionContext.closing = true;
captionContext.step(16);
assert.equal(captionContext.photographs[1].caption.classList.contains('is-detail-caption'), false,
  'The title is already returning while the photo and backdrop are settling.');
captionContext.zoom.value = captionContext.y.value = captionContext.shade.value = 0;
captionContext.step(32);
assert.equal(captionContext.closed, true);
assert.equal(captionContext.returnedCaption, null);

// The lightbox's own title also passes through intermediate opacity values.
const frequencySource = source.match(/  function frequency\(state\) \{[\s\S]*?\n  \}/)?.[0];
assert.ok(frequencySource);
captionContext.advanceSpring = advanceSpring;
captionContext.closing = false;
captionContext.zoom.value = 1;
captionContext.previousTime = 0;
captionContext.states = [captionContext.caption];
vm.runInContext(frequencySource, captionContext);
let previous = 0;
for (let time = 16; time <= 640; time += 16) {
  captionContext.step(time);
  const opacity = captionContext.caption.value;
  assert.ok(opacity >= previous && opacity - previous < .08, 'The lightbox title fades progressively.');
  previous = opacity;
}
assert.ok(previous > .99);

// Preserve the gallery's scroll position without clipping the document. Touch
// and wheel already belong to the dialog; keyboard scrolling must also stay put.
const keySource = source.match(/  document.addEventListener\('keydown', function\(event\) \{[\s\S]*?\n  \}\);/)?.[0];
assert.ok(keySource);
const keyboard = { dialog: { open: true }, opening: false,
  document: { addEventListener(type, listener) { keyboard.press = listener; } } };
vm.createContext(keyboard);
vm.runInContext(keySource, keyboard);
function keyEvent(key, target = 'stage') {
  return { key, prevented: false, preventDefault() { this.prevented = true; },
    target: { closest(selector) {
      if (target === 'input' && selector.includes('input')) return {};
      if (target === 'button' && selector.startsWith('button')) return {};
      return null;
    } } };
}
for (const key of ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']) {
  const event = keyEvent(key);
  keyboard.press(event);
  assert.equal(event.prevented, true, key + ' must not move the gallery behind an open detail.');
}
const buttonSpace = keyEvent(' ', 'button');
keyboard.press(buttonSpace);
assert.equal(buttonSpace.prevented, false, 'Space can still activate the Close button.');
const inputSpace = keyEvent(' ', 'input');
keyboard.press(inputSpace);
assert.equal(inputSpace.prevented, false, 'Editable controls retain their native input behavior.');
keyboard.dialog.open = false;
const pageDown = keyEvent('PageDown');
keyboard.press(pageDown);
assert.equal(pageDown.prevented, false, 'The closed gallery scrolls normally.');
console.log('Detail checks passed: interruption, last-tap-wins decoding, immediate caption returns, unclipped placement, and progressive lightbox titles.');
