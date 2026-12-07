import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { advanceSpring, createDismissGesture, createWheelSwipe, createWheelDirection, dismissalOpacity, sampleVelocity, shouldDismissPull, swipeTarget, retargetReturn } from '../public/js/fotografia-motion.js';
import { measureLightbox } from '../public/js/lightbox-layout.js';
import { connectPressFeedback } from '../public/js/press.js';

const source = await fs.readFile(new URL('../public/js/fotografia-detail.js', import.meta.url), 'utf8');

// These controller tests advance the canonical spring clock themselves. The
// independent compositor suite verifies its optional presentation animations.
function controllerContext(context) {
  context.syncMotion ??= () => {};
  context.syncCompositor ??= () => {};
  context.clearCompositor ??= () => {};
  context.compositor ??= { remove() {} };
  context.modalGuard ??= { isolate() {}, release() {} };
  return vm.createContext(context);
}

const resume = source.match(/  function resumeClosing\(freshInput = false\) \{[\s\S]*?\n  \}/)?.[0];
const pointerDown = source.match(/  stage.addEventListener\('pointerdown', function\(event\) \{[\s\S]*?\n  \}\);/)?.[0];
const openSource = source.match(/  async function open\(index, options = \{\}\) \{[\s\S]*?\n  \}/)?.[0];
const presentSource = source.match(/  function presentDialog\(\) \{[\s\S]*?\n  \}/)?.[0];
assert.ok(resume && pointerDown && openSource && presentSource);

const spring = (value, velocity = 0) => ({ value, velocity, target: 0 });
const context = {
  closing: true, returning: true, closeCanInterrupt: false, returnPanel: null,
  performance: { now: () => 250 }, exposureProgress: () => .8,
  exposureRed: 1, closingTintAt: () => .4, frozenProgress: .7, closingStarted: 100,
  revealStarted: -1, coverStarted: -1, pointer: null, selected: 0, opening: false,
  photographs: [
    { image: { getBoundingClientRect: () => ({ left: 24, right: 340, top: 200, bottom: 500 }) } },
    { image: { getBoundingClientRect: () => ({ left: 100, right: 340, top: 600, bottom: 800 }) } }
  ], position: spring(0), zoom: spring(.4, -.6), pullX: spring(12, 70), y: spring(80, -120),
  shade: spring(.3), press: spring(.99), fade: spring(1),
  dialog: { open: true },
  panels: new Map([[0, { print: { getBoundingClientRect: () => ({ left: 24, right: 340, top: 200, bottom: 500 }) } }]]),
  clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
  holdReturnedCaption() {}, restoreReturn() {}, presentDialog() {}, select() {}, wake() {}, settleWheel() {}, stopScroll() {},
  trackpad: { reset() {} },
  stage: { addEventListener(type, callback) { context.pointerDown = callback; }, setPointerCapture() {} },
  beginGesture() { context.pointer = { background: null }; },
  open(index) { context.opened = index; }
};
controllerContext(context);
vm.runInContext(resume + '\nthis.resume = resumeClosing;\n' + pointerDown, context);

assert.equal(context.resume(), false, 'An inertial tail cannot reopen an explicit close.');
assert.equal(context.closing, true);
context.resume(true);
assert.equal(context.closing, false, 'A fresh touch immediately interrupts even an explicit close.');
assert.equal(context.returning, false);
assert.equal(context.zoom.value, .4, 'The image continues from its current visible scale.');
assert.equal(context.zoom.velocity, -.6, 'Interruption retains the existing spring velocity.');
assert.equal(context.y.value, 80);
assert.equal(context.pullX.value, 12);
assert.equal(context.pullX.velocity, 70, 'A diagonal return can be interrupted without losing lateral momentum.');
assert.equal(context.pullX.target, 0);
assert.equal(context.zoom.target, 1);
assert.equal(context.shade.target, 1);

// Resuming an already-visible return preserves its shade and restores modal
// focus only after the return state and spring targets have been updated.
{
  const order = [];
  context.closing = context.returning = true;
  context.presentDialog = () => { order.push('present'); };
  context.modalGuard.isolate = () => {
    assert.equal(context.closing, false);
    assert.equal(context.returning, false);
    assert.equal(context.shade.value, .3);
    assert.equal(context.shade.target, 1);
    assert.equal(context.zoom.target, 1);
    order.push('isolate');
  };
  context.wake = () => { order.push('wake'); };
  context.resume(true);
  assert.deepEqual(order, ['present', 'isolate', 'wake']);
}

// The closing layer does not capture a fresh swipe or reopen the old image.
// Native gallery links now receive taps directly, without manual hit testing.
context.closing = true;
context.pointer = null;
context.pointerDown({ target: { closest: () => null }, isPrimary: true, button: 0,
  clientX: 180, clientY: 650, timeStamp: 300, pointerId: 2, pointerType: 'touch',
  preventDefault() { throw new Error('A closing layer must not consume the gallery gesture.'); } });
assert.equal(context.opened, undefined);
assert.equal(context.pointer, null, 'A new photo tap does not begin a gesture on the old photo.');

// After carousel browsing, put the gallery destination in place on finger-down
// while the backdrop is still opaque. Re-anchoring must leave the held photo
// in exactly the same viewport position, including hit testing its background.
{
  const gallerySource = await fs.readFile(new URL('../public/js/fotografia.js', import.meta.url), 'utf8');
  const ensure = gallerySource.match(/  function ensurePhotoVisible\([^)]*\) \{[\s\S]*?\n  \}/)[0];
  const measurePhoto = gallerySource.match(/  function measurePhoto\(index\) \{[\s\S]*?\n  \}/)[0];
  const prepare = source.match(/  function prepareGallery\(index\) \{[\s\S]*?\n  \}/)?.[0] || '';
  const begin = source.match(/  function beginGesture\([^)]*\) \{[\s\S]*?\n  \}/)[0];
  const scrolls = [];
  const gesture = {
    closing: false, opening: false, pointer: null, selected: 1, origin: { index: 0 }, viewport: 844, frame: 0, scrollTimeline: false,
    position: { value: 1, target: 1, velocity: 0 }, zoom: { value: 1, target: 1, velocity: 0 },
    pullX: spring(0), y: spring(0), shade: spring(1), press: spring(1), fade: spring(1),
    window: { scrollY: 200, scrollTo({ top }) { this.scrollY = top; scrolls.push(top); } },
    dialog: { open: true, style: { top: '200px' } },
    photographs: [null, { y: 2400, height: 240 }],
    clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
    scrollFor: (photo, center) => photo.y + photo.height / 2 - center,
    trackpad: { reset() {} }, cancelAnimationFrame() {}, draw() {},
    settleWheel() {}, stopScroll() {}, wake() {},
    stage: { addEventListener(type, callback) { gesture.down = callback; }, setPointerCapture() {} }
  };
  gesture.photographs[1].image = { getBoundingClientRect() {
    const top = 2400 - gesture.window.scrollY;
    return { top, bottom: top + 240, left: 24, width: 300, height: 240, right: 324 };
  } };
  const visibleBox = () => {
    const top = Number.parseFloat(gesture.dialog.style.top) - gesture.window.scrollY + 180;
    return { top, bottom: top + 300, left: 24, right: 366 };
  };
  gesture.panels = new Map([[1, { print: { getBoundingClientRect: visibleBox } }]]);
  const originalBox = visibleBox();
  controllerContext(gesture);
  vm.runInContext(measurePhoto + '\n' + ensure + '\n' + prepare + '\n' + begin + '\n' + pointerDown, gesture);
  gesture.down({ target: { closest: () => null }, isPrimary: true, button: 0,
    clientX: 195, clientY: 300, timeStamp: 0, pointerId: 1, pointerType: 'touch', preventDefault() {} });
  assert.equal(scrolls.length, 1, 'The offscreen destination scrolls on pointerdown, before a pull or release.');
  assert.equal(gesture.window.scrollY, 2098);
  assert.deepEqual(visibleBox(), originalBox, 'The lightbox stays anchored under the finger during the gallery move.');
  assert.equal(gesture.pointer.background, false, 'Repositioning must not turn a photo press into a background tap.');
  assert.equal(gesture.shade.value, 1, 'The gallery moves while fully covered.');
  assert.equal(gesture.press.target, 1, 'Touching the open lightbox does not shrink its photo.');
  for (let i = 0; i < 30; i++) advanceSpring(gesture.press, .016, 38);
  assert.equal(gesture.press.value, 1, 'Holding in the lightbox has no down-scale animation.');
  gesture.prepareGallery(1);
  assert.equal(scrolls.length, 1, 'Preparing the actual dismissal does not move the page again.');
}

// Exercise the real async opener. The most recent tap wins even when decodes
// finish out of order, and the backdrop keeps its current opacity and velocity.
const pending = new Map();
const simpleElement = () => ({ classList: { add() {}, remove() {} }, style: { setProperty() {} }, setAttribute() {}, removeAttribute() {} });
const openingContext = {
  dialog: { open: true, dataset: {}, append() {}, showModal() { throw new Error('Already open modal must be reused.'); } },
  closing: true, opening: false, selected: 0, prepared: -1, openVersion: 0, frame: 12, reducedMotion: { matches: false },
  photographs: Array.from({ length: 3 }, (_, i) => ({ print: { ...simpleElement(),
    getBoundingClientRect: () => ({ left: 24 + i, top: 200 + i * 200, width: 250, height: 180 }) },
    image: { getBoundingClientRect: () => ({ left: 24 + i, top: 200 + i * 200, width: 250, height: 180 }) } })),
  position: spring(0), zoom: spring(.4, -.6), pullX: spring(12, 70), y: spring(80, -120), shade: spring(.35, -.2),
  press: spring(1), fade: spring(1), ink: spring(0), caption: spring(0),
  settings: { effect: 'page' }, openingEffect: 'detail', gallery: {}, panels: new Map([[1, {}], [2, {}]]),
  pressFeedback: { take() { return { value: .975, velocity: -.12 }; } },
  performance: { now: () => 350 },
  getComputedStyle: () => ({ opacity: '0', filter: 'none' }),
  document: { activeElement: null, documentElement: simpleElement() },
  stage: { classList: { remove() {} }, focus() {} },
  wheelSwipe: { reset() {} }, trackpad: { reset() {} }, wheelGuard: false, background: 'white',
  cancelAnimationFrame() {}, clearOpeningTint() {}, releaseOpening() {}, restoreReturn() {}, restoreOpeningPanel() {},
  openingPanel: null, panelAt: () => ({ element: {} }),
  handoff() { openingContext.handoffs = (openingContext.handoffs || 0) + 1; }, beforeOpen() {}, cancelReturnedCaption() {},
  load(index) { return new Promise(resolve => pending.set(index, resolve)); },
  measurePhoto(index) { return openingContext.photographs[index].image.getBoundingClientRect(); },
  reset(state, value) { state.value = state.target = value; state.velocity = 0; },
  reveal() {}, describe() {}, measure() {}, fadeOpeningTint() {}, wake() {}, presentDialog() {},
  resumeClosing(fresh) { openingContext.resumed = fresh; return true; },
  render() { openingContext.rendered = openingContext.position.value; }
};
controllerContext(openingContext);
vm.runInContext(openSource + '\nthis.openPhoto = open;', openingContext);
await openingContext.openPhoto(0, { keyboard: false });
assert.equal(openingContext.resumed, true, 'Tapping the returning photo resumes its current spring.');
assert.equal(pending.size, 0, 'The same image does not restart decoding or its animation.');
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
assert.equal(openingContext.press.value, .975, 'Opening starts at the visible down scale.');
assert.equal(openingContext.press.velocity, -.12, 'Opening preserves the live press velocity.');
assert.equal(openingContext.press.target, 1);

// Start again after a fully completed dismissal, with no returning panel left.
openingContext.dialog.open = false;
openingContext.selected = -1;
const freshTap = openingContext.openPhoto(1, { keyboard: false });
pending.get(1)({});
await freshTap;
assert.equal(openingContext.rendered, 1);
assert.equal(openingContext.press.value, .975, 'Fresh opening carries the same press feedback as an interruption.');
assert.equal(openingContext.press.velocity, -.12);

// The gallery remains interactive during a fresh image decode too. Feedback
// on a later thumbnail must correspond to the photo that actually opens.
pending.clear();
openingContext.dialog.open = false;
const pendingFresh = openingContext.openPhoto(0, { keyboard: false });
const replacingFresh = openingContext.openPhoto(2, { keyboard: false });
assert.ok(pending.has(2), 'A later thumbnail tap must not be discarded during a fresh decode.');
pending.get(2)({});
await replacingFresh;
pending.get(0)({});
await pendingFresh;
assert.equal(openingContext.rendered, 2, 'The last fresh tap wins even when the first decode finishes later.');
openingContext.dialog.open = true;

// Exercise the actual opener and presentation together. A newly exposed
// backdrop must already have the right opacity before display/layout/focus,
// and focus must wait until the photo's first rendered frame is prepared.
for (const mode of [
  { name: 'fresh', interrupted: false, reduced: false, opacity: 0 },
  { name: 'reduced motion', interrupted: false, reduced: true, opacity: 1 },
  { name: 'interrupted return', interrupted: true, reduced: false, opacity: .35 }
]) {
  const order = [];
  let shown = mode.interrupted;
  const panel = { element: {} };
  const presentation = {
    ...openingContext, closing: mode.interrupted, opening: false, selected: mode.interrupted ? 1 : -1,
    openVersion: 0, frame: 0, reducedMotion: { matches: mode.reduced },
    photographs: [openingContext.photographs[0]], panels: new Map([[0, panel]]),
    backdrop: { style: { opacity: 1 } }, track: { style: {} }, close: { style: {} }, info: { style: {} },
    dialog: { ...simpleElement(), dataset: {}, append() {},
      get open() { return shown; },
      set open(value) { assertStaged('display'); shown = value; order.push('open'); }
    },
    window: { scrollY: 521, addEventListener() {} }, handleWheel() {},
    stage: { classList: { remove() {} }, focus(options) {
      assert.equal(options.preventScroll, true);
      assert.ok(order.includes('render'), 'Focus must not expose an unprepared photo layer.');
      assertStaged('focus'); order.push('focus');
    } },
    modalGuard: { isolate() {
      assert.ok(order.includes('render'), 'Modal isolation must follow the first render.');
      order.push('isolate'); presentation.stage.focus({ preventScroll: true });
    }, release() {} },
    load: async () => ({}), handoff() {}, panelAt: () => panel,
    measurePhoto: () => ({ left: 24, top: 100, width: 250, height: 180, bottom: 280 }),
    describe() { assertStaged('description'); order.push('describe'); },
    measure() { assertStaged('measurement'); order.push('measure'); },
    render() { assertStaged('render'); order.push('render'); },
    fadeOpeningTint() { order.push('tint'); },
    wake() { order.push('wake'); }
  };
  for (const name of ['position', 'zoom', 'pullX', 'y', 'press', 'fade', 'ink', 'caption']) presentation[name] = spring(.7);
  presentation.shade = spring(mode.interrupted ? .35 : .7, mode.interrupted ? -.2 : 0);
  function assertStaged(step) {
    assert.equal(presentation.backdrop.style.opacity, mode.opacity, `${mode.name}: the cover is staged before ${step}.`);
    assert.equal(presentation.track.style.opacity, 1, `${mode.name}: the photo track is staged before ${step}.`);
    assert.equal(presentation.close.style.opacity, 0, `${mode.name}: the close control is staged before ${step}.`);
    assert.equal(presentation.info.style.opacity, 0, `${mode.name}: text is staged before ${step}.`);
  }
  controllerContext(presentation);
  vm.runInContext(presentSource + '\n' + openSource, presentation);
  await presentation.open(0, { keyboard: false });
  assert.deepEqual(order, ['open', 'describe', 'measure', 'render', 'tint', 'isolate', 'focus', 'wake']);
  assert.equal(presentation.shade.velocity, mode.interrupted ? -.2 : 0,
    'Staging preserves the live interrupted backdrop spring.');
  assert.equal(presentation.dialog.style.top, '521px');
}
const galleryCSS = await fs.readFile(new URL('../public/css/fotografia.css', import.meta.url), 'utf8');
assert.match(galleryCSS.match(/\.detail-background\s*\{[^}]*\}/)?.[0] || '', /\bopacity:\s*0\s*;/,
  'An uninitialized backdrop must be transparent before the first presentation.');

// The very first opening after a scroll uses the current parallax position,
// even if decoding spans another scroll and the DOM retains its old sample.
{
  const gallerySource = await fs.readFile(new URL('../public/js/fotografia.js', import.meta.url), 'utf8');
  const geometry = ['measurePhoto', 'driftAt'].map(name =>
    gallerySource.match(new RegExp('  function ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}'))[0]).join('\n');
  let finishDecode, transferredPress = false;
  const photo = { y: 1000, width: 250, height: 180, speed: .14, range: 220, upward: true, nativeParallax: true };
  const firstOpening = {
    ...openingContext, photographs: [photo], panels: new Map(),
    dialog: { open: false, dataset: {}, style: {}, append() {} }, closing: false, opening: false, selected: -1, openVersion: 0,
    frame: 0, scrollTimeline: true, roomTop: 300, viewport: 844,
    window: { scrollY: 500, scrollTo() { throw new Error('Opening measurement must not reposition the gallery.'); } },
    clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
    load() { return new Promise(resolve => { finishDecode = resolve; }); },
    pressFeedback: { take() { transferredPress = true; return { value: .975, velocity: -.12 }; } },
    presentDialog() { firstOpening.dialog.open = true; firstOpening.dialog.style.top = firstOpening.window.scrollY + 'px'; },
    render() { firstOpening.firstFrame = { ...firstOpening.origin.rect }; }
  };
  for (const name of ['position', 'zoom', 'pullX', 'y', 'shade', 'press', 'fade', 'ink', 'caption']) firstOpening[name] = spring(0);
  controllerContext(firstOpening);
  vm.runInContext(geometry + '\n' + openSource, firstOpening);
  const oldDrift = firstOpening.driftAt(photo, 400);
  const staleBox = () => {
    assert.equal(transferredPress, true, 'Measure after transferring the visible press scale.');
    const top = firstOpening.roomTop + photo.y + oldDrift - firstOpening.window.scrollY;
    return { top, bottom: top + 180, left: 24, right: 274, width: 250, height: 180 };
  };
  photo.image = { getBoundingClientRect: staleBox };
  photo.print = { ...simpleElement(), getBoundingClientRect: staleBox };
  const opening = firstOpening.open(0, { keyboard: false });
  assert.equal(firstOpening.firstFrame, undefined, 'The source stays in the gallery while the first image decodes.');
  firstOpening.window.scrollY = 700;
  finishDecode({});
  await opening;
  const expectedTop = firstOpening.roomTop + photo.y + firstOpening.driftAt(photo, 700) - 700;
  assert.equal(firstOpening.firstFrame.top, expectedTop, 'The FIRST opening uses the latest scroll, not the old DOM animation sample.');
  assert.notEqual(firstOpening.firstFrame.top, staleBox().top);
  assert.equal(firstOpening.firstFrame.bottom, expectedTop + 180);
  assert.equal(firstOpening.firstFrame.left, 24);
  assert.equal(firstOpening.firstFrame.width, 250);
  assert.equal(firstOpening.dialog.style.top, '700px', 'Thumbnail geometry and lightbox anchoring use the same scroll position.');
}

// Return starts on the first closing frame, rather than after dialog.close().
// A new horizontal scroll view can still paint its old offset after its logical
// scrollLeft has changed. Exercise real opening/render/selection with those two
// offsets deliberately separated, on first opening and a cached-image reopen.
{
  const extracted = ['render', 'select', 'restoreOpeningPanel', 'handoff', 'finishClose'].map(name =>
    source.match(new RegExp('  function ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}'))[0]).join('\n');
  let finishDecode, paintedScrollLeft = 0, logicalScrollLeft = 0, hidden = 0;
  const fixture = {
    ...openingContext,
    dialog: { ...simpleElement(), open: false, dataset: {}, style: {}, contains: () => false,
      append(element) { element.parent = this; } },
    window: { scrollY: 700, dispatchEvent() {} },
    document: { activeElement: null }, CustomEvent: class {},
    opening: false, closing: false, returning: false, selected: -1, described: -1,
    returnPanel: null, openingPanel: null, source: null, pointer: null, wheelDragging: false,
    nativeScroll: false, openVersion: 0, prepared: -1, frame: 0,
    width: 390, height: 844, stride: 414, touchInput: { matches: true },
    exposureIndex: -1, revealStarted: -1, pageContent: [],
    panels: new Map(), decoded: new Map(), slots: [], photographs: [],
    settings: { effect: 'page', red: false },
    stage: { classList: { remove() {} }, focus() {},
      get scrollLeft() { return logicalScrollLeft; },
      set scrollLeft(value) { logicalScrollLeft = value; } },
    backdrop: { style: {} }, track: { style: {} }, close: { style: {} }, info: { style: {} }, status: {},
    clamp: (value, min, max) => Math.max(min, Math.min(max, value)),
    load() { return new Promise(resolve => { finishDecode = resolve; }); },
    pressFeedback: { take: () => ({ value: 1, velocity: 0 }) },
    presentDialog() { fixture.dialog.open = true; fixture.dialog.style.top = fixture.window.scrollY + 'px'; },
    measurePhoto(index) { return fixture.photographs[index].image.getBoundingClientRect(); },
    measure() { logicalScrollLeft = fixture.position.value * fixture.stride; },
    exposureProgress: () => 1, positionReturnedCaption() {}, holdReturnedCaption() {}, releaseReturnedCaption() {},
    restoreSource() { if (fixture.source) fixture.source.style.visibility = ''; fixture.source = null; },
    releaseWheelListener() {}, restoreFocus() {},
    panelAt(index) {
      if (fixture.panels.has(index)) return fixture.panels.get(index);
      const element = { parent: fixture.slots[index], style: {}, setAttribute() {}, remove() { this.parent = null; } };
      const panel = { element, print: { style: {} }, image: fixture.photographs[index].decodedImage,
        width: 330, centerY: 400, developing: true };
      fixture.panels.set(index, panel);
      return panel;
    }
  };
  for (const name of ['position', 'zoom', 'pullX', 'y', 'shade', 'press', 'fade', 'ink', 'caption']) fixture[name] = spring(0);
  function bounds(panel) {
    const parent = panel.element.parent;
    const baseX = parent === fixture.dialog ? 0 : parent.index * fixture.stride - paintedScrollLeft;
    const baseY = Number.parseFloat(fixture.dialog.style.top) - fixture.window.scrollY;
    const [, x, y] = panel.element.style.transform.match(/translate3d\(([^p]+)px,([^p]+)px,0\)/).map(Number);
    const [, dx, dy, scale] = panel.print.style.transform.match(/translate3d\(([^p]+)px,([^p]+)px,0\) scale\(([^)]+)\)/).map(Number);
    return { left: baseX + x + fixture.width / 2 + dx - panel.width * scale / 2,
      top: baseY + y + panel.centerY + dy - panel.width * .75 * scale / 2,
      width: panel.width * scale, height: panel.width * .75 * scale };
  }
  for (let index = 0; index < 5; index++) {
    fixture.slots.push({ index, append(element) { element.parent = this; } });
    const print = simpleElement();
    let visibility = '';
    Object.defineProperty(print.style, 'visibility', { get: () => visibility, set(value) {
      visibility = value;
      if (value !== 'hidden') return;
      const panel = fixture.panels.get(index);
      assert.equal(panel.element.parent, fixture.dialog, 'The source cannot disappear while the replacement depends on a stale scroll layer.');
      assert.equal(panel.element.style.visibility, '');
      assert.equal(panel.image.style.opacity, 1);
      assert.deepEqual(bounds(panel), { left: 24 + index * 7, top: 1200 - fixture.window.scrollY, width: 250, height: 187.5 },
        'The first presented bitmap exactly covers its source before the source is hidden.');
      hidden++;
    } });
    fixture.photographs.push({ print, ratio: .75,
      image: { alt: 'Photo ' + index, getBoundingClientRect: () => ({ left: 24 + index * 7,
        top: 1200 - fixture.window.scrollY, width: 250, height: 187.5, bottom: 1387.5 - fixture.window.scrollY }) },
      decodedImage: { complete: true, naturalWidth: 1200, style: { opacity: 0 } }
    });
  }
  controllerContext(fixture);
  vm.runInContext(openSource + '\n' + extracted, fixture);
  for (const [attempt, index] of [2, 2, 3].entries()) {
    fixture.window.scrollY = 700 + attempt * 150;
    paintedScrollLeft = 0;
    const opened = fixture.open(index, { keyboard: false });
    assert.equal(fixture.photographs[index].print.style.visibility, '', 'Keep the source visible throughout fresh decoding.');
    assert.equal(fixture.dialog.open, false, 'Decoding does not reveal a blank overlay.');
    finishDecode({});
    await opened;
    const panel = fixture.panels.get(index);
    assert.equal(hidden, attempt + 1);
    assert.equal(logicalScrollLeft, index * fixture.stride);
    assert.equal(paintedScrollLeft, 0, 'The regression deliberately withholds the compositor scroll commit.');
    assert.equal(panel.element.parent, fixture.dialog, 'A nonzero selected photograph opens outside the scroller on every presentation.');
    const image = panel.image;
    fixture.zoom.value = .4;
    fixture.render(16);
    assert.equal(panel.element.parent, fixture.dialog, 'The opening stays independent of scrollLeft while moving.');
    paintedScrollLeft = logicalScrollLeft;
    if (attempt === 1) {
      const before = bounds(panel);
      fixture.position.target = index + 1;
      fixture.pointer = { axis: 'x' };
      fixture.render(32);
      assert.equal(panel.element.parent, fixture.slots[index], 'A fresh horizontal gesture immediately restores carousel ownership.');
      assert.deepEqual(bounds(panel), before, 'Reattaching for a swipe preserves the displayed image frame.');
    } else {
      fixture.zoom.value = 1;
      fixture.zoom.velocity = .1;
      fixture.render(32);
      assert.equal(panel.element.parent, fixture.dialog, 'Crossing scale one during the spring is not a settled opening.');
      fixture.zoom.velocity = 0;
      fixture.render(48);
      assert.equal(panel.element.parent, fixture.slots[index], 'A settled opening returns to its stable slot.');
    }
    assert.equal(panel.image, image, 'The layer handoff never replaces the decoded bitmap.');
    assert.equal(fixture.openingPanel, null);
    fixture.dialog.open = false;
    fixture.finishClose();
    assert.equal(fixture.photographs[index].print.style.visibility, '');
  }
}

function captionElement() {
  const classes = new Set();
  return { style: {}, classList: { add(name) { classes.add(name); },
    remove(name) { classes.delete(name); }, contains(name) { return classes.has(name); } } };
}
const captionSources = ['holdReturnedCaption', 'revealReturnedCaption', 'releaseReturnedCaption', 'handoff'].map(name => {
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
assert.equal(firstCaption.classList.contains('is-detail-caption'), true, 'An unfinished pull keeps its own gallery title hidden.');
openingContext.closing = openingContext.returning = true;
openingContext.revealReturnedCaption();
assert.equal(firstCaption.classList.contains('is-detail-caption'), false, 'Revealing a title starts its following fade.');
assert.equal(firstCaption.style.translate, '', 'The title starts from its gallery position before the return renderer runs.');
openingContext.y.value = 0;

// The actual async opener cannot cancel or restart the previous CSS fade.
const replacement = openingContext.openPhoto(1, { keyboard: false });
pending.get(1)({});
await replacement;
assert.equal(firstCaption.classList.contains('is-detail-caption'), false);
assert.equal(firstCaption.style.translate, '', 'Reopening clears the previous title translation.');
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
// A ready image must also have its current geometry and visibility applied
// before it takes over from the gallery thumbnail, including a reused panel.
{
  const panel = { element: { style: { visibility: 'hidden' }, setAttribute() {} },
    print: { style: {} }, image: { style: { opacity: 0 }, complete: true, naturalWidth: 1200 },
    width: 200, centerY: 200, developing: true };
  let hidden = 0;
  const printStyle = {};
  const handoff = {
    returnPanel: null, openingPanel: null, nativeScroll: false, closing: false, returning: false, pointer: null, wheelDragging: false,
    position: spring(0), pullX: spring(0), y: spring(0), zoom: spring(0), press: spring(1),
    shade: spring(0), fade: spring(1), ink: spring(0), caption: spring(0),
    width: 390, height: 844, stride: 414, exposureIndex: 0, revealStarted: -1, touchInput: { matches: true },
    origin: { index: 0, rect: { left: 24, top: 200, width: 100, height: 80 } },
    window: { scrollY: 0, dispatchEvent() {} }, settings: { red: false },
    photographs: [{ ratio: .8, print: { style: printStyle }, image: { alt: 'Photo' } }],
    panels: new Map([[0, panel]]), panelAt: () => panel,
    stage: { scrollLeft: 0 }, backdrop: { style: {} }, track: { style: { opacity: 0 } },
    close: { style: {} }, info: { style: {} }, dialog: { open: true, style: { opacity: 0 } },
    source: null, selected: -1, prepared: -1, status: {}, openingEffect: 'page',
    exposureProgress: () => 1, positionReturnedCaption() {}, restoreSource() {}, releaseReturnedCaption() {},
    holdReturnedCaption() {}, releaseOpening() {}, CustomEvent: class {},
    clamp: (v, min, max) => Math.max(min, Math.min(max, v))
  };
  Object.defineProperty(printStyle, 'visibility', { set(value) {
    if (value !== 'hidden') return;
    assert.equal(panel.element.style.visibility, '', 'The replacement panel is visible before hiding its thumbnail.');
    assert.ok(panel.print.style.transform, 'The replacement is positioned before the source handoff.');
    assert.equal(panel.image.style.opacity, 1, 'A previous exposure cannot leave the replacement transparent.');
    assert.equal(handoff.track.style.opacity, 1, 'The replacement track is visible before the source handoff.');
    assert.equal(handoff.dialog.style.opacity, 1);
    hidden++;
  } });
  const renderSource = source.match(/  function render\(now\) \{[\s\S]*?\n  \}/)[0];
  controllerContext(handoff);
  vm.runInContext(selectSource + '\n' + renderSource, handoff);
  handoff.render(0);
  assert.equal(hidden, 1, 'The thumbnail and prepared image exchange visibility in the same render.');
}
// Carousel selection prepares its grid destination behind the opaque layer,
// before another finger-down can start to uncover it.
{
  const order = [];
  const selection = {
    selected: 0, prepared: -1, source: null, status: {}, panels: new Map(), closing: false,
    dialog: { open: true }, shade: spring(1),
    photographs: Array.from({ length: 4 }, (_, index) => ({ image: { alt: 'Photo ' + index } })),
    restoreSource() {}, releaseReturnedCaption() {},
    prepareGallery(index) { selection.prepared = index; order.push(['grid', index]); },
    window: { dispatchEvent(event) { order.push(['route', event.detail.index]); } },
    CustomEvent: class { constructor(type, { detail }) { this.detail = detail; } }
  };
  controllerContext(selection);
  vm.runInContext(selectSource, selection);
  selection.select(1); selection.select(2); selection.select(3);
  assert.deepEqual(order, [['grid', 1], ['route', 1], ['grid', 2], ['route', 2], ['grid', 3], ['route', 3]],
    'Every new carousel photo gets its own destination before a dismissal can begin.');
  selection.select(3);
  assert.equal(order.length, 6, 'An unchanged selection cannot keep moving the gallery.');
  selection.shade.value = .4;
  selection.select(2);
  assert.deepEqual(order.at(-1), ['route', 2]);
  assert.equal(order.length, 7, 'Do not reposition the page through a partly transparent backdrop.');
  selection.shade.value = 1;
  selection.select(2);
  assert.deepEqual(order.at(-1), ['grid', 2], 'An unchanged selection is prepared as soon as the opening cover becomes opaque.');
  assert.equal(order.length, 8);
}
const captionContext = {
  reset(state, value) { state.value = state.target = value; state.velocity = 0; },
  photographs: Array.from({ length: 2 }, (_, i) => ({ print: { style: {} }, image: { alt: 'Photo ' + i },
    caption: captionElement(), ratio: .75 })),
  panels: new Map([0, 1].map(i => [i, { image: { complete: true, naturalWidth: 300 } }])),
  selected: -1, prepared: -1, source: null, status: {}, dialog: { open: true, close() { captionContext.closed = true; } },
  openingEffect: 'page', closing: false, returning: true, exposureIndex: 1, returnedCaption: null,
  position: spring(1), zoom: spring(.04), pullX: spring(0), y: spring(1), shade: spring(.2), fade: spring(1),
  ink: spring(0), caption: spring(0), press: spring(1), described: 1, states: [],
  pointer: null, wheelDragging: false, frame: 0, previousTime: 0, width: 390, height: 844,
  coverStarted: -1, revealStarted: -1, closingStarted: 0, reducedMotion: { matches: false }, touchInput: { matches: true },
  window: { dispatchEvent() {} }, CustomEvent: class {},
  clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
  restoreSource() { if (captionContext.source) captionContext.source.style.visibility = ''; captionContext.source = null; },
  origin: { index: 1, rect: { bottom: 488 } },
  render() {},
  releaseOpening() {}, restoreReturn() {}, restoreOpeningPanel() {},
  finishClose() { captionContext.handoff(); captionContext.finished = true; },
  restoreFocus() { throw new Error('Settling must not refocus a gallery that is already scrolling.'); },
  requestAnimationFrame() { return 1; }
};
captionContext.position.target = 1;
controllerContext(captionContext);
vm.runInContext(captionSources + '\n' + selectSource + '\n' + tickSource + '\nthis.selectPhoto = select; this.step = tick;', captionContext);
captionContext.selectPhoto(0);
assert.equal(captionContext.photographs[0].caption.classList.contains('is-detail-caption'), true);
captionContext.selectPhoto(1);
assert.equal(captionContext.photographs[1].caption.classList.contains('is-detail-caption'), true);
assert.equal(captionContext.photographs[0].print.style.visibility, '');
captionContext.closing = true;
captionContext.step(16);
assert.equal(captionContext.photographs[1].caption.classList.contains('is-detail-caption'), true,
  'The grid title waits through the beginning of dismissal.');
captionContext.zoom.value = .8;
captionContext.step(128);
assert.equal(captionContext.photographs[1].caption.classList.contains('is-detail-caption'), true,
  'Elapsed time alone cannot reveal a title while the photo is still far from its grid size.');
captionContext.zoom.value = .4;
captionContext.step(320);
assert.equal(captionContext.photographs[1].caption.classList.contains('is-detail-caption'), true,
  'The title stays hidden while the return is still visibly in motion.');
captionContext.zoom.value = .02;
captionContext.step(336);
assert.equal(captionContext.photographs[1].caption.classList.contains('is-detail-caption'), false,
  'The following title fades in as the returning photo approaches the grid.');
captionContext.holdReturnedCaption(1);
captionContext.closing = false;
captionContext.step(352);
assert.equal(captionContext.photographs[1].caption.classList.contains('is-detail-caption'), true,
  'Reopening cancels the delayed return fade without a stale timer revealing the title.');
captionContext.closing = true;
captionContext.zoom.value = captionContext.y.value = captionContext.shade.value = 0;
captionContext.step(368);
assert.equal(captionContext.closed, true);
assert.equal(captionContext.finished, true, 'Cleanup finishes in the return frame, before another input task.');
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

// Pulling before the opening spring finishes must take over its current frame.
// Advancing that spring while the finger is held can move the image upward.
const pullSources = ['reset', 'beginGesture', 'moveGesture', 'endGesture'].map(name => {
  const body = source.match(new RegExp('  function ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}'))?.[0];
  assert.ok(body, name);
  return body;
}).join('\n');
const pull = {
  photographs: [{ ratio: .75 }], position: spring(0), zoom: spring(.35, 5),
  pullX: spring(0), y: spring(0), shade: spring(1), press: spring(1), fade: spring(1),
  ink: spring(0), caption: spring(0), pointer: null,
  closing: false, returning: false, nativeScroll: false, wheelDragging: false,
  width: 390, height: 844, stride: 414, frame: 0, previousTime: 0,
  openingEffect: 'page', exposureIndex: 0, described: 0, coverStarted: -1, revealStarted: -1,
  reducedMotion: { matches: false }, touchInput: { matches: true }, advanceSpring, dismissalOpacity, sampleVelocity, shouldDismissPull, swipeTarget,
  clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
  stage: { hasPointerCapture: () => false },
  stopScroll() {}, wake() {}, render() {}, requestAnimationFrame() { return 1; },
  scrollToPhoto(index) { pull.position.target = index; }
};
pull.states = [pull.zoom, pull.pullX, pull.y, pull.shade, pull.press];
controllerContext(pull);
vm.runInContext(pullSources + '\n' + frequencySource + '\n' + tickSource, pull);
pull.beginGesture(100, 200, 0, 1, 'touch', 0);
pull.moveGesture(100, 210, 16);
for (let time = 32; time <= 160; time += 16) pull.tick(time);
assert.equal(pull.zoom.value, .35, 'The opening frame stays under the held finger.');
assert.equal(pull.zoom.velocity, 0, 'The old opening velocity no longer moves against the pull.');
assert.equal(pull.y.value, 10, 'Holding still does not move the dragged image.');
pull.moveGesture(100, 215, 176);
pull.tick(192);
assert.equal(pull.y.value, 15, 'Another downward movement goes downward by the same distance.');
assert.equal(pull.zoom.value, .35);
pull.endGesture(208, true);
assert.equal(pull.zoom.target, 1, 'Cancelling the pull resumes opening from its held frame.');
pull.tick(224);
assert.ok(pull.zoom.value > .35 && pull.zoom.value < 1);
pull.beginGesture(100, 200, 240, 2, 'touch', 0);
const beforeHorizontal = pull.zoom.value;
pull.moveGesture(80, 200, 256);
pull.tick(272);
assert.equal(pull.pointer.axis, 'x');
assert.ok(pull.zoom.value > beforeHorizontal, 'Horizontal browsing retains its opening animation.');

// Short flicks use release speed; slow adjustments, taps, reversals, and a
// cancelled gesture must still return to the lightbox. Run on phone and iPad.
pull.dismiss = () => { pull.dismissed = pull.closing = pull.returning = true; };
function pullDismisses(height, samples, released, cancelled = false) {
  pull.height = height;
  pull.dismissed = pull.closing = pull.returning = false;
  pull.reset(pull.position, 0); pull.reset(pull.zoom, 1); pull.reset(pull.pullX, 0); pull.reset(pull.y, 0);
  pull.reset(pull.shade, 1);
  pull.beginGesture(100, 200, 0, 1, 'touch', 0);
  for (const [time, distance] of samples) pull.moveGesture(100, 200 + distance, time);
  pull.endGesture(released, cancelled);
  return pull.dismissed;
}
for (const height of [667, 844, 1194]) {
  assert.equal(pullDismisses(height, [[50, 40]], 60), true, 'A quick 40px flick dismisses.');
  assert.equal(pullDismisses(height, [[30, 18]], 36), true, 'A short 18px flick commits on phone and iPad.');
  assert.equal(pullDismisses(height, [[200, 6], [216, 20]], 220), true, 'Holding before a flick cannot dilute its release speed.');
  assert.equal(pullDismisses(height, [[80, 10], [160, 20], [240, 30], [320, 40]], 330), false, 'A continuously sampled slow pull stays open.');
  assert.equal(pullDismisses(height, [[400, 40]], 410), false, 'A slow 40px adjustment stays open.');
  assert.equal(pullDismisses(height, [[600, 180]], 610), true, 'A long slow pull still dismisses.');
  assert.equal(pullDismisses(height, [[8, 8]], 16), false, 'Tap-sized movement cannot dismiss, even at speed.');
  assert.equal(pullDismisses(height, [[50, 40]], 250), false, 'Pausing removes old flick velocity.');
  assert.equal(pullDismisses(height, [[160, 160], [220, 100]], 230), false, 'An upward reversal cancels the dismissal.');
  assert.equal(pullDismisses(height, [[50, 180]], 60, true), false, 'Pointer cancellation never dismisses.');
}

// A fast sideways stroke can begin with a few pixels of vertical thumb roll.
// Exercise the actual move/release handlers, including a last point delivered
// only on pointerup, rather than testing a vertical flick in isolation.
{
  const originalPhotos = pull.photographs;
  pull.photographs = Array.from({ length: 5 }, () => ({ ratio: .75 }));
  function stroke(samples, released) {
    pull.closing = pull.returning = pull.dismissed = false;
    pull.reset(pull.position, 2); pull.reset(pull.zoom, 1);
    pull.reset(pull.pullX, 0); pull.reset(pull.y, 0); pull.reset(pull.shade, 1);
    pull.beginGesture(100, 200, 0, 1, 'touch', 2);
    for (const [time, dx, dy] of samples) pull.moveGesture(100 + dx, 200 + dy, time);
    const [time, dx, dy] = released;
    pull.endGesture(time, false, 100 + dx, 200 + dy);
    return { dismissed: pull.dismissed, target: pull.position.target };
  }
  for (const height of [667, 844, 1194]) {
    pull.height = height;
    assert.deepEqual(stroke([[8, 2, 9], [16, -24, 12], [32, -85, 24]], [36, -90, 26]),
      { dismissed: false, target: 3 }, 'Vertical onset noise must not turn a fast left swipe into dismissal.');
    assert.deepEqual(stroke([[8, 3, 10], [24, 55, 20]], [28, 65, 23]),
      { dismissed: false, target: 1 }, 'Rightward browsing has the same tolerance.');
    assert.deepEqual(stroke([[8, 2, -9], [16, -24, -12]], [36, -90, 26]),
      { dismissed: false, target: 3 }, 'Upward onset noise and a downward release tail still browse sideways.');
    assert.deepEqual(stroke([[8, 2, 10]], [28, 75, 22]),
      { dismissed: false, target: 1 }, 'The final pointerup coordinate can establish horizontal intent.');
    assert.equal(stroke([[12, -22, 3], [28, -60, 95]], [32, -65, 110]).dismissed, false,
      'Once a horizontal swipe is established, its vertical tail cannot dismiss.');
    assert.equal(stroke([[12, 2, 10], [26, 18, 38], [48, 75, 100]], [54, 90, 120]).dismissed, true,
      'A deliberate downward stroke retains its diagonal dismissal.');
    assert.equal(stroke([[12, 2, 10], [26, -18, 38], [48, -75, 100]], [54, -90, 120]).dismissed, true,
      'Diagonal dismissal remains available in both directions.');
    assert.equal(stroke([[12, 2, 10], [26, 18, 38], [48, 120, 90]], [54, 140, 105]).dismissed, true,
      'An established downward pull stays locked when its arc later becomes more horizontal.');
  }

  pull.closing = pull.returning = pull.dismissed = false;
  pull.reset(pull.position, 2); pull.reset(pull.zoom, .5);
  pull.reset(pull.pullX, 0); pull.reset(pull.y, 0); pull.reset(pull.shade, 1);
  pull.beginGesture(100, 200, 0, 1, 'touch', 2);
  pull.moveGesture(102, 210, 8);
  pull.moveGesture(125, 212, 16);
  assert.ok(Math.abs((2 - pull.position.value) * pull.stride + pull.pullX.value - 25) < 1e-9,
    'Horizontal takeover transfers the finger displacement into the carousel without adding a jump.');
  assert.equal(pull.y.value, 10, 'The small vertical offset remains visible at takeover instead of snapping away.');
  assert.equal(pull.y.target, 0, 'That offset eases back through the existing spring.');
  assert.equal(pull.zoom.target, 1, 'Horizontal takeover resumes an interrupted opening.');

  // Retain every spring between strokes, including the small vertical offset
  // left by thumb roll. Each new flick starts before the last landing finishes.
  for (const direction of [-1, 1]) {
    pull.closing = pull.returning = pull.dismissed = false;
    pull.reset(pull.position, direction === -1 ? 0 : 4); pull.reset(pull.zoom, 1);
    pull.reset(pull.pullX, 0); pull.reset(pull.y, 0); pull.reset(pull.shade, 1);
    for (let flick = 0; flick < 3; flick++) {
      const time = flick * 90, intended = pull.position.target;
      pull.beginGesture(200, 300, time, flick + 1, 'touch', intended);
      pull.pointer.background = flick === 2;
      pull.moveGesture(200 + direction * 2, 309, time + 8);
      pull.moveGesture(200 + direction * 45, 316, time + 20);
      pull.endGesture(time + 36, false, 200 + direction * 90, 326);
      assert.equal(pull.dismissed, false, `Touch flick ${flick + 1} stays in the carousel, even from its background.`);
      assert.equal(pull.position.target, intended - direction);
      for (const state of [pull.position, ...pull.states]) advanceSpring(state, .054, pull.frequency(state));
      assert.notEqual(pull.position.value, pull.position.target, 'The next flick really interrupts a moving photo.');
    }
  }
  pull.photographs = originalPhotos;
}

// Programmatic gallery scrolling can disturb iOS client coordinates in queued
// touch events. Screen movement still describes the finger correctly. Exercise
// all three real pointer listeners, with a covered-page scroll on the third tap.
{
  const prepare = source.match(/  function prepareGallery\(index\) \{[\s\S]*?\n  \}/)[0];
  const point = source.match(/  function gesturePoint\(event\) \{[\s\S]*?\n  \}/)?.[0] || '';
  const listeners = ['pointerdown', 'pointermove', 'pointerup'].map(type =>
    source.match(new RegExp("  stage.addEventListener\\('" + type + "', function\\(event\\) \\{[\\s\\S]*?\\n  \\}\\);"))[0]).join('\n');
  const handlers = {};
  let preparations = 0, pageShift = 0;
  const phone = {
    photographs: Array.from({ length: 10 }, () => ({ ratio: .75 })),
    position: spring(4), zoom: spring(1), pullX: spring(0), y: spring(0), shade: spring(1), press: spring(1), fade: spring(1),
    ink: spring(1), caption: spring(1),
    pointer: null, selected: 4, origin: { index: 4 }, closing: false, returning: false, dismissed: false,
    coverStarted: -1, width: 390, stride: 414, height: 844, touchInput: { matches: true },
    dialog: { open: true, style: { top: '1000px' } },
    window: { scrollY: 1000, visualViewport: { scale: 1 } },
    panels: new Map(Array.from({ length: 10 }, (_, index) => [index, { print: { getBoundingClientRect() {
      return { left: 24, right: 366, top: 200, bottom: 600 };
    } } }])),
    stage: { addEventListener(type, handler) { handlers[type] = handler; }, setPointerCapture() {}, hasPointerCapture() { return false; } },
    trackpad: { reset() {} }, settleWheel() {}, stopScroll() {}, wake() {},
    ensurePhotoVisible() {
      if (++preparations === 3) phone.window.scrollY += pageShift;
      return { left: 24, right: 300, top: 200, bottom: 400, width: 276, height: 200 };
    },
    scrollToPhoto(index) { phone.position.target = index; },
    dismiss() { phone.dismissed = phone.closing = true; },
    clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
    sampleVelocity, dismissalOpacity, shouldDismissPull, swipeTarget
  };
  controllerContext(phone);
  vm.runInContext(pullSources + '\n' + frequencySource + '\n' + prepare + '\n' + point + '\n' + listeners, phone);
  function event(id, time, dx = 0, dy = 0, clientShift = 0) {
    return { isPrimary: true, button: 0, pointerId: id, pointerType: 'touch', timeStamp: time,
      clientX: 160 + dx, clientY: 300 + dy + clientShift,
      screenX: 160 + dx * phone.window.visualViewport.scale, screenY: 380 + dy * phone.window.visualViewport.scale,
      target: { closest() { return null; } }, preventDefault() {} };
  }
  for (const direction of [-1, 1]) for (const shift of [-700, 700]) for (const scale of [1, 2]) for (const shiftedEvent of ['move', 'release', 'both']) {
    preparations = 0; pageShift = shift;
    phone.closing = phone.dismissed = false;
    phone.window.scrollY = 1000; phone.window.visualViewport.scale = scale;
    phone.reset(phone.position, 4); phone.reset(phone.zoom, 1);
    phone.reset(phone.pullX, 0); phone.reset(phone.y, 0); phone.reset(phone.shade, 1);
    for (let flick = 0; flick < 3; flick++) {
      const time = flick * 90, id = flick + 1, intended = phone.position.target, origin = phone.position.value;
      phone.selected = Math.round(phone.position.value);
      handlers.pointerdown(event(id, time));
      handlers.pointermove(event(id, time + 8, direction * 8, 2, flick === 2 && shiftedEvent !== 'release' ? shift : 0));
      handlers.pointermove(event(id, time + 20, direction * 45, 16));
      handlers.pointerup(event(id, time + 36, direction * 90, 26, flick === 2 && shiftedEvent !== 'move' ? shift : 0));
      assert.equal(phone.dismissed, false, `Mobile flick ${flick + 1} cannot treat a ${shift}px page scroll as finger movement.`);
      assert.equal(phone.position.target, intended - direction);
      assert.ok(Math.abs((origin - phone.position.value) * phone.stride - direction * 90) < 1e-9,
        'Physical screen travel maps back to the same CSS distance, including when zoomed.');
      assert.equal(phone.y.value, 0, 'Page movement never gives a sideways swipe a vertical offset.');
      for (const state of [phone.position, phone.zoom, phone.pullX, phone.y, phone.shade]) advanceSpring(state, .054, phone.frequency(state));
    }
    assert.equal(phone.window.scrollY, 1000 + shift, 'The gallery still prepares its offscreen destination on finger-down.');
    assert.equal(phone.dialog.style.top, phone.window.scrollY + 'px', 'The visible layer stays anchored during preparation.');
    preparations = 2;
    handlers.pointerdown(event(4, 300));
    handlers.pointermove(event(4, 312, 12, 20, shift));
    handlers.pointerup(event(4, 328, 30, 80, -shift));
    assert.equal(phone.dismissed, true, 'A real downward flick still dismisses after gallery repositioning.');
    assert.equal(phone.y.value, 80);
    assert.equal(phone.pullX.value, 30, 'Deliberate diagonal movement keeps both components of the finger\'s pull.');
  }
}

pullDismisses(844, [[12, 8]], 14);
pull.reset(pull.y, 0); pull.reset(pull.pullX, 0);
pull.closing = pull.returning = pull.dismissed = false;
pull.beginGesture(100, 200, 0, 1, 'touch', 0);
pull.moveGesture(105, 208, 12);
pull.endGesture(28, false, 112, 224);
assert.equal(pull.dismissed, true, 'The release coordinate completes a flick between browser move events.');
assert.equal(pull.pullX.value, 12, 'A diagonal pull follows the finger horizontally too.');
assert.ok(pull.pullX.velocity > 400 && pull.y.velocity > 800);
pull.closing = pull.returning = false;
const openingFrequency = pull.frequency(pull.zoom);
pull.closing = pull.returning = true;
assert.ok(pull.frequency(pull.zoom) < openingFrequency, 'The return has a looser spring than opening.');
assert.equal(pull.frequency(pull.zoom), pull.frequency(pull.y), 'Scale and offset share the soft return pace.');
assert.equal(pull.frequency(pull.zoom), pull.frequency(pull.pullX));
assert.ok(pull.frequency(pull.shade) > pull.frequency(pull.zoom), 'The backdrop clears promptly alongside the gentler photo arc.');
const returnFrequency = pull.frequency(pull.zoom);
pull.touchInput.matches = false;
assert.ok(returnFrequency < pull.frequency(pull.zoom), 'Mobile return has a slightly fuller arc than desktop.');
pull.closing = pull.returning = false;
assert.ok(openingFrequency < pull.frequency(pull.zoom), 'Touch opening is softer than the desktop opening.');
pull.touchInput.matches = true;
pull.zoom.value = 0; pull.zoom.target = 1;
assert.ok(pull.frequency(pull.shade) > pull.frequency(pull.zoom), 'The mobile opening cover clears the grid slightly before the photo lands.');
for (const fps of [30, 60, 120]) {
  const opening = { value: 0, velocity: 0, target: 1 };
  const returning = { value: 1, velocity: 0, target: 0 };
  for (let frame = 1; frame <= fps; frame++) {
    advanceSpring(opening, 1 / fps, openingFrequency);
    advanceSpring(returning, 1 / fps, returnFrequency);
    assert.ok(opening.value >= 0 && opening.value <= 1 && returning.value >= 0 && returning.value <= 1,
      'The softer mobile springs remain bounded at every refresh rate.');
    if (frame === Math.round(fps * .2)) {
      assert.ok(opening.value > .88 && opening.value < .96, 'Opening leaves room for a softer landing without feeling delayed.');
      assert.ok(returning.value > .20 && returning.value < .25, 'Dismissal keeps a gentler pace than opening.');
    }
  }
  assert.equal(opening.value, 1);
  assert.equal(returning.value, 0);
}

// A partially offscreen thumbnail must be reachable without the stage clipping
// the return. Exercise the real renderer before/after moving its existing node,
// including horizontal motion and a page that has already been scrolled.
const returnSources = ['liftReturn', 'restoreReturn', 'restoreOpeningPanel', 'render'].map(name => {
  const body = source.match(new RegExp('  function ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}'))?.[0];
  assert.ok(body, name);
  return body;
}).join('\n');
const pressDocument = new EventTarget(), pressWindow = new EventTarget(), pressMotion = new EventTarget();
pressMotion.matches = false;
const pressFrames = new Map();
let pressTime = 0, pressFrameId = 0;
Object.assign(globalThis, { document: pressDocument, window: pressWindow,
  performance: { now: () => pressTime },
  requestAnimationFrame(callback) { pressFrames.set(++pressFrameId, callback); return pressFrameId; },
  cancelAnimationFrame(id) { pressFrames.delete(id); } });
const returnFeedback = connectPressFeedback(pressMotion);
function galleryPrint() {
  const styles = new Map();
  return { tagName: 'A', closest() { return this; },
    style: { setProperty: (key, value) => styles.set(key, value), removeProperty: key => styles.delete(key) },
    get scale() { return Number(styles.get('--press-scale') ?? 1); } };
}
function pressOn(element, type, properties = {}) {
  const event = new Event(type);
  Object.defineProperty(event, 'target', { value: element });
  Object.assign(event, { isPrimary: true, button: 0, pointerId: 1, clientX: 120, clientY: 650 }, properties);
  pressDocument.dispatchEvent(event);
}
const returnContext = {
  returnPanel: null, openingPanel: null, nativeScroll: false, closing: true, returning: true, pointer: null, wheelDragging: false,
  position: spring(2.2, -.4), pullX: spring(22, 180), y: spring(150, -60), zoom: spring(.3, -.2), press: spring(1),
  shade: spring(.4), fade: spring(1), ink: spring(0), caption: spring(0),
  width: 390, height: 700, stride: 414, exposureIndex: -1, revealStarted: -1, touchInput: { matches: true },
  origin: { index: 2, rect: { left: 90, top: 650, width: 250, height: 187.5, bottom: 837.5 } },
  window: { scrollY: 421 }, settings: { red: false },
  photographs: Array.from({ length: 5 }, () => ({ ratio: .75, print: galleryPrint() })),
  pressFeedback: returnFeedback, wake() {},
  panels: new Map(), slots: [],
  stage: { scrollLeft: 0 }, backdrop: { style: {} }, track: { style: {} },
  close: { style: {} }, info: { style: {} },
  dialog: { style: { top: '421px' },
    append(element) { element.parent = this; } },
  exposureProgress: () => 1, positionReturnedCaption() {}, select() {},
  clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
  panelAt(index) { return returnContext.panels.get(index); }
};
returnContext.press.target = 1;
for (let index = 0; index < 5; index++) {
  const slot = { index, append(element) { element.parent = this; } };
  const element = { parent: slot, style: {}, setAttribute() {} };
  returnContext.slots.push(slot);
  returnContext.panels.set(index, { element, print: { style: {} }, image: { style: {} }, width: 330, centerY: 350 });
}
controllerContext(returnContext);
vm.runInContext(returnSources, returnContext);
{
  // On opening a later photo, Safari may still display the old scroll offset.
  // A retained neighbor must be hidden, and cold neighbors can wait to decode.
  const warm = returnContext.panels.get(1);
  const cold = returnContext.panels.get(3);
  returnContext.panels.delete(3);
  const opening = { ...returnContext, closing: false, returning: false, pullX: spring(0), y: spring(0),
    position: { value: 2, target: 2, velocity: 0 }, zoom: spring(0), shade: spring(0) };
  const requested = [];
  opening.panelAt = index => { requested.push(index); return returnContext.panels.get(index) || cold; };
  vm.runInNewContext(returnSources + '\nrender(0);', opening);
  assert.equal(warm.element.style.visibility, 'hidden');
  assert.equal(returnContext.panels.get(2).element.style.visibility, '');
  assert.ok(!requested.includes(3), 'Cold neighbors do not decode on the opening frame.');
  opening.position.target = 3;
  opening.render(16);
  assert.ok(requested.includes(3), 'An immediate horizontal browse can request the next photo.');
  assert.equal(cold.element.style.visibility, '');
  returnContext.panels.set(3, cold);
}
const returningPanel = returnContext.panels.get(2);
const sameImage = returningPanel.image;
const samePrint = returningPanel.print;
function returnBounds() {
  const panel = returningPanel;
  const parent = panel.element.parent;
  const baseX = parent === returnContext.dialog ? 0 : parent.index * returnContext.stride - returnContext.stage.scrollLeft;
  const baseY = parseFloat(returnContext.dialog.style.top) - returnContext.window.scrollY;
  const [, x, y] = panel.element.style.transform.match(/translate3d\(([^p]+)px,([^p]+)px,0\)/).map(Number);
  const [, dx, dy, scale] = panel.print.style.transform.match(/translate3d\(([^p]+)px,([^p]+)px,0\) scale\(([^)]+)\)/).map(Number);
  return { left: baseX + x + returnContext.width / 2 + dx - panel.width * scale / 2,
    bottom: baseY + y + panel.centerY + dy + panel.width * .75 * scale / 2, width: panel.width * scale };
}
returnContext.render(0);
assert.equal(returnContext.panels.get(1).element.style.visibility, 'hidden', 'A diagonal return cannot expose a neighboring photo.');
assert.equal(returningPanel.element.style.visibility, '');
returnContext.closing = false;
returnContext.pointer = { axis: 'x' };
returnContext.render(0);
assert.equal(returnContext.panels.get(1).element.style.visibility, '', 'Fresh horizontal browsing restores neighbors immediately.');
returnContext.pointer = null;
returnContext.position.target = 3;
returnContext.render(0);
assert.equal(returnContext.panels.get(1).element.style.visibility, '', 'Neighbors stay visible after releasing an interrupted horizontal swipe.');
returnContext.closing = true;
returnContext.pointer = null;
const beforeLift = returnBounds();
assert.ok(beforeLift.bottom > returnContext.height, 'This return crosses the old viewport clipping edge.');
returnContext.liftReturn(2);
returnContext.render(16);
assert.equal(returningPanel.element.parent, returnContext.dialog, 'The returning print leaves the clipped scroller.');
assert.equal(returnContext.dialog.style.top, '421px', 'The absolute layer stays at the current page position.');
assert.ok(Math.abs(returnBounds().left - beforeLift.left) < 1e-9, 'Moving the node preserves its horizontal position.');
assert.equal(returnBounds().bottom, beforeLift.bottom, 'Moving the node preserves its bottom edge, even outside the viewport.');

// Test the visible returning print, not just whether a click eventually opens.
// Native thumbnail input must retarget this layer while dismissal is running.
const thumb = returnContext.photographs[2].print;
const restingTransform = returningPanel.print.style.transform;
pressOn(thumb, 'pointerdown');
advanceSpring(returnContext.press, .016, 38);
returnContext.render(32);
assert.notEqual(returningPanel.print.style.transform, restingTransform,
  'A down press changes the VISIBLE returning photograph before dismissal completes.');
assert.ok(returnContext.press.value < 1 && returnContext.press.value > .97);
assert.equal(returnContext.closing, true, 'Press feedback does not prematurely reopen the lightbox.');
assert.equal(returnContext.zoom.target, 0, 'The return trajectory is independent of press feedback.');
assert.equal(pressFrames.size, 0, 'Only the lightbox loop advances the bound press spring.');
pressOn(thumb, 'pointermove', { clientY: 670 });
assert.equal(returnContext.press.target, 1, 'A scroll releases the visible press immediately.');
for (let i = 0; i < 100; i++) advanceSpring(returnContext.press, .016, 38);
returnContext.render(48);
assert.equal(returningPanel.print.style.transform, restingTransform);
returnContext.photographs[2].image = { getBoundingClientRect() {
  return { left: 90, top: 532, width: 250, height: 187.5, bottom: 719.5 };
} };
returnContext.window.scrollY += 100;
returnContext.render(24);
assert.equal(returnContext.origin.rect.top, 632, 'The return target follows the extra upward parallax during native scrolling.');
assert.ok(Math.abs(returnBounds().bottom - (beforeLift.bottom - 100 - 18 * .7)) < 1e-8,
  'The image scrolls with the page while its spring continues toward the moving thumbnail.');
returnContext.position.value = 2.05;
returnContext.render(32);
const beforeRestore = returnBounds();
returnContext.restoreReturn();
returnContext.render(48);
assert.ok(Math.abs(returnBounds().left - beforeRestore.left) < 1e-9, 'Interruption resumes the carousel without a horizontal jump.');
assert.equal(returnBounds().bottom, beforeRestore.bottom);
assert.equal(returningPanel.image, sameImage, 'No new decode or image swap is introduced during return.');
assert.equal(returningPanel.print, samePrint);
assert.equal(returningPanel.element.parent, returnContext.slots[2]);
assert.equal(returnContext.zoom.velocity, -.2, 'The existing spring velocity survives the layer change.');
assert.equal(returnContext.dialog.style.top, '521px', 'Reopening anchors the same page layer at the new scroll position.');
assert.equal(returnContext.returnPanel, null);
returnContext.restoreReturn();

// Dismiss while the carousel is still moving across the midpoint between two
// photos. Use the actual dismissal and renderer, not a stubbed close action.
{
  const functions = ['reset', 'frequency', 'scrollToPhoto', 'dismiss'].map(name =>
    source.match(new RegExp('  function ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}'))[0]).join('\n');
  const gallery = {};
  Object.assign(returnContext, {
    gallery, focusReturn: gallery, opening: false, selected: 2, source: null,
    performance: { now: () => 100 }, retargetReturn,
    settings: { red: false, effect: 'page' }, decoded: new Map(),
    wheelSwipe: { reset() {} }, trackpad: { lock() {} },
    stopScroll() {}, releaseOpening() {}, releaseDialog() {},
    holdReturnedCaption() { returnContext.captionHidden = true; },
    revealReturnedCaption() { returnContext.captionHidden = false; },
    restoreSource() { if (returnContext.source) returnContext.source.style.opacity = ''; returnContext.source = null; },
    prepareGallery() { return { left: 90, right: 340, top: 450, bottom: 637.5, width: 250, height: 187.5 }; }
  });
  returnContext.dialog.open = true;
  for (const panel of returnContext.panels.values()) panel.element.remove = function() {};
  vm.runInContext(functions, returnContext);
  for (const [position, velocity] of [[2.49, 4], [1.51, -4]]) for (const originalPhoto of [2, 1]) {
    returnContext.restoreReturn();
    returnContext.closing = returnContext.returning = false;
    returnContext.reset(returnContext.position, position);
    returnContext.position.target = velocity > 0 ? 3 : 1;
    returnContext.position.velocity = velocity;
    returnContext.reset(returnContext.zoom, originalPhoto === 2 ? 1 : .4);
    returnContext.reset(returnContext.pullX, 32); returnContext.pullX.velocity = 180;
    returnContext.reset(returnContext.y, 80); returnContext.y.velocity = 400;
    returnContext.reset(returnContext.shade, .97); returnContext.reset(returnContext.fade, 1);
    returnContext.reset(returnContext.press, 1);
    returnContext.origin = { index: originalPhoto,
      rect: { left: 90, top: 450, bottom: 637.5, width: 250, height: 187.5 } };
    returnContext.render(0);
    const before = returnBounds();
    const horizontalVelocity = returnContext.pullX.velocity - returnContext.position.velocity * returnContext.stride;
    returnContext.dismiss();
    assert.equal(returnContext.captionHidden, true, 'The committed dismissal holds the title for its later following fade.');
    returnContext.render(100);
    const after = returnBounds();
    for (const key of ['left', 'bottom', 'width']) assert.ok(Math.abs(after[key] - before[key]) < 1e-9,
      `Dismissal must preserve the currently displayed ${key}, even when the opening belonged to another photo.`);
    assert.equal(returnContext.shade.value, .97, 'The backdrop cannot disappear at the handoff.');
    assert.equal(returnContext.pullX.velocity - returnContext.position.velocity * returnContext.stride, horizontalVelocity,
      'The displayed horizontal velocity survives the change from carousel to return.');
    let opacity = returnContext.shade.value;
    for (let frame = 1; frame <= 80; frame++) {
      for (const state of [returnContext.position, returnContext.zoom, returnContext.pullX, returnContext.y, returnContext.shade]) {
        advanceSpring(state, 1 / 120, returnContext.frequency(state));
      }
      returnContext.render(100 + frame * 1000 / 120);
      assert.equal(returningPanel.element.style.visibility, '', 'Horizontal momentum cannot hide the returning photo.');
      assert.equal(returnContext.panels.get(3).element.style.visibility, 'hidden', 'The neighboring photo cannot replace the return.');
      assert.ok(returnContext.shade.value <= opacity && opacity - returnContext.shade.value < .06,
        'The grid emerges through intermediate backdrop opacity values.');
      opacity = returnContext.shade.value;
    }
  }
  returnContext.restoreReturn();
}

// Controls and image geometry stay relative to the lightbox's page layer,
// even when its document position differs from the visible viewport origin.
for (const top of [0, 100, -30]) {
  const frame = measureLightbox({ clientWidth: 390, clientHeight: 700,
    getBoundingClientRect() { return { top }; },
    querySelector(selector) { return { getBoundingClientRect() {
      return selector === '.detail-close' ? { bottom: top + 56 } : { top: top + 600 };
    } }; }
  });
  assert.deepEqual(frame, { width: 390, height: 700, edge: 24, imageTop: 80, imageBottom: 576 });
}

// Preserve the gallery's scroll position without clipping the document. Touch
// and wheel already belong to the dialog; keyboard scrolling must also stay put.
const keySource = source.match(/  document.addEventListener\('keydown', function\(event\) \{[\s\S]*?\n  \}\);/)?.[0];
assert.ok(keySource);
const keyboard = { dialog: { open: true }, opening: false, closing: false,
  close: { focus(options) { keyboard.focusOptions = options; keyboard.document.activeElement = this; } },
  purchase: { focus(options) { keyboard.focusOptions = options; keyboard.document.activeElement = this; } },
  info: { inert: true },
  dismiss(interruptible) { keyboard.dismissed = { interruptible }; },
  document: { addEventListener(type, listener) { keyboard.press = listener; } } };
controllerContext(keyboard);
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
for (const shiftKey of [false, true]) {
  const tab = { ...keyEvent('Tab'), shiftKey };
  keyboard.press(tab);
  assert.equal(tab.prevented, true, 'Hidden purchase controls stay out of the tab order.');
  assert.equal(keyboard.focusOptions.preventScroll, true);
}
keyboard.info.inert = false;
keyboard.document.activeElement = keyboard.close;
keyboard.press(keyEvent('Tab'));
assert.equal(keyboard.document.activeElement, keyboard.purchase, 'Tab reaches Purchase Print when the photo details are visible.');
keyboard.press(keyEvent('Tab'));
assert.equal(keyboard.document.activeElement, keyboard.close, 'Tab wraps back to Close.');
keyboard.press({ ...keyEvent('Tab'), shiftKey: true });
assert.equal(keyboard.document.activeElement, keyboard.purchase, 'Shift+Tab wraps back to Purchase Print.');
const escape = keyEvent('Escape');
keyboard.press(escape);
assert.equal(escape.prevented, true);
assert.equal(keyboard.dismissed.interruptible, false, 'Escape closes without relying on a native modal.');
keyboard.closing = true;
const closingTab = keyEvent('Tab');
keyboard.press(closingTab);
assert.equal(closingTab.prevented, false, 'Dismissal releases keyboard focus immediately.');
const closingPageDown = keyEvent('PageDown');
keyboard.press(closingPageDown);
assert.equal(closingPageDown.prevented, false, 'The gallery can scroll before the return settles.');
keyboard.dialog.open = false;
const pageDown = keyEvent('PageDown');
keyboard.press(pageDown);
assert.equal(pageDown.prevented, false, 'The closed gallery scrolls normally.');

// A real touch can pan the page even when its pointer event was cancelled.
// Consume native panning only inside the active lightbox, never during return.
const touchSource = source.match(/  dialog.addEventListener\('touchmove', function\(event\) \{[\s\S]*?\n  \}, \{ passive: false \}\);/)?.[0];
assert.ok(touchSource);
const touch = { closing: false, dialog: { open: true,
  addEventListener(type, callback, options) {
    assert.equal(type, 'touchmove');
    assert.equal(options.passive, false);
    touch.move = callback;
  } } };
controllerContext(touch);
vm.runInContext(touchSource, touch);
function touchMove(cancelable = true) {
  const event = { cancelable, prevented: false, preventDefault() { this.prevented = true; } };
  touch.move(event);
  return event.prevented;
}
assert.equal(touchMove(), true, 'The photo gesture cannot also pan the page.');
assert.equal(touchMove(false), false, 'Uncancelable events are left alone.');
touch.closing = true;
assert.equal(touchMove(), false, 'Fresh scrolling works while the returning photo is still visible.');
touch.closing = false;
touch.dialog.open = false;
assert.equal(touchMove(), false, 'The closed dialog does not capture scrolling.');

// The lightbox never enters Safari's top layer or creates its fixed backdrop.
// Dismissal keeps the same visual layer open and releases page input immediately.
const lifecycleSources = ['presentDialog', 'releaseDialog', 'finishClose', 'releaseWheelListener'].map(name => {
  const body = source.match(new RegExp('  function ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}'))?.[0];
  assert.ok(body, name);
  return body;
}).join('\n');
const closedSource = source.match(/  dialog.addEventListener\('close', finishClose\);/)?.[0];
assert.ok(closedSource);
const layerClasses = new Set();
const queuedCloses = [];
const lifecycle = {
  pageContent: Array.from({ length: 2 }, () => ({ get inert() { return false; },
    set inert(_) { throw new Error('Opening and closing cannot invalidate every gallery photograph with inherited inert styles.'); } })),
  modalGuard: {
    isolate() { lifecycle.isolated = true; },
    release() { lifecycle.isolated = false; }
  },
  backdrop: { style: {} }, track: { style: {} }, close: { style: {} }, info: { style: {} },
  shade: spring(.35), fade: spring(1), ink: spring(.1), caption: spring(.2),
  closing: false, wheelGuard: false, handleWheel() {},
  dialog: { open: false, attributes: {}, style: { top: '421px' },
    classList: { add(name) { layerClasses.add(name); }, remove(name) { layerClasses.delete(name); } },
    setAttribute(name, value) { this.attributes[name] = value; },
    close() { this.open = false; queuedCloses.push(() => lifecycle.onClose()); },
    show() { throw new Error('Presentation must not run dialog autofocus.'); },
    showModal() { throw new Error('Presentation must not create a native viewport layer.'); },
    addEventListener(type, callback) { lifecycle.onClose = callback; } },
  document: { get documentElement() {
    throw new Error('The lightbox must not change the root scroll view during presentation or dismissal.');
  } },
  window: { scrollY: 421,
    addEventListener(type, listener, options) {
      assert.equal(type, 'wheel'); assert.equal(options.passive, false); assert.equal(options.capture, true);
      this.wheel = listener;
    },
    removeEventListener(type, listener, capture) {
      assert.equal(type, 'wheel'); assert.equal(capture, true);
      if (this.wheel === listener) delete this.wheel;
    },
    scrollTo() { throw new Error('Dismissal must not reset page scroll.'); } },
  restoreFocus() {},
  cancelAnimationFrame() { throw new Error('Releasing modality must not cancel the return animation.'); }
};
controllerContext(lifecycle);
vm.runInContext(lifecycleSources + '\n' + closedSource, lifecycle);
lifecycle.presentDialog();
assert.equal(lifecycle.dialog.open, true);
assert.equal(lifecycle.dialog.attributes['aria-modal'], 'true');
assert.notEqual(lifecycle.isolated, true, 'Presentation stages the layer without moving focus before rendering.');
assert.equal(lifecycle.backdrop.style.opacity, .35);
assert.equal(lifecycle.track.style.opacity, 1);
assert.equal(lifecycle.close.style.opacity, .1);
assert.equal(lifecycle.info.style.opacity, .2);
// The opener/resume tests above cover the caller's safe isolation point.
lifecycle.modalGuard.isolate();
assert.equal(lifecycle.isolated, true, 'The rendered lightbox contains gallery input.');
assert.equal(lifecycle.window.wheel, lifecycle.handleWheel);
lifecycle.closing = true;
lifecycle.releaseDialog();
assert.equal(lifecycle.window.wheel, undefined, 'A tap dismissal immediately releases ordinary wheel scrolling.');
assert.equal(lifecycle.dialog.open, true);
assert.equal(lifecycle.dialog.attributes['aria-modal'], 'false');
assert.equal(lifecycle.isolated, false, 'The page accepts fresh input at the start of dismissal.');
assert.equal(layerClasses.has('is-closing'), true);
assert.equal(lifecycle.window.scrollY, 421);
assert.equal(queuedCloses.length, 0, 'Starting the return does not close and reopen the rendered dialog.');
// With an active trackpad stroke, capture survives the return until its idle
// boundary. A fresh opening can then register the same function again.
lifecycle.wheelGuard = true;
lifecycle.presentDialog();
lifecycle.releaseDialog();
assert.equal(lifecycle.window.wheel, lifecycle.handleWheel);
lifecycle.wheelGuard = false;
lifecycle.releaseWheelListener();
assert.equal(lifecycle.window.wheel, undefined);
lifecycle.closing = false;
lifecycle.window.scrollY = 521;
lifecycle.presentDialog();
assert.equal(lifecycle.dialog.style.top, '521px', 'Reopening anchors at the current page position.');
assert.equal(lifecycle.isolated, false, 'Reanchoring alone must not focus before the caller is ready.');
lifecycle.modalGuard.isolate();
assert.equal(lifecycle.isolated, true, 'The interrupted return contains focus again at its caller\'s isolation point.');
assert.equal(layerClasses.has('is-closing'), false);
assert.equal(queuedCloses.length, 0);
// A completed return still queues a close event. A new image can open first.
lifecycle.dialog.close();
lifecycle.presentDialog();
queuedCloses.shift()();

// A completed dismissal releases panels but keeps a bounded decoded cache.
// Reopening the same photo or its neighbor must not create another Image.
const loadSource = source.match(/  function load\(index(?:, refresh = false)?\) \{[\s\S]*?\n  \}/)?.[0];
assert.ok(loadSource);
let decodes = 0;
Object.assign(lifecycle, {
  photographs: Array.from({ length: 12 }, (_, index) => ({ src: `photo-${index}`, fallbackSrc: `photo-${index}.jpg`,
    image: { getAttribute() { return `photo-${index}`; } } })),
  decoded: new Map(), panels: new Map(),
  Image: class {
    getAttribute(name) { return this[name]; }
    decode() { decodes++; return Promise.resolve(); }
  },
  cancelAnimationFrame() {}, clearOpeningTint() {}, handoff() {},
  frame: 0, pointer: null, closing: true, opening: false, selected: 0, described: 0, nativeScroll: false,
  stage: { classList: { remove() {} } }, trackpad: { reset() {} }, wheelGuard: false,
  CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } }
});
lifecycle.dialog.removeAttribute = name => { delete lifecycle.dialog.attributes[name]; };
lifecycle.dialog.contains = () => false;
let closeNotifications = 0, handoffs = 0;
lifecycle.window.dispatchEvent = () => { closeNotifications++; };
lifecycle.handoff = () => { handoffs++; };
vm.runInContext(loadSource, lifecycle);
for (let i = 0; i < 5; i++) await lifecycle.load(i);
const firstDecoded = await lifecycle.load(0);
lifecycle.dialog.close();
lifecycle.finishClose();
assert.equal(closeNotifications, 1, 'Closing announces completion before the next input task.');
assert.equal(handoffs, 1);
// The next photo is still decoding when the old native close event arrives.
lifecycle.opening = true;
queuedCloses.shift()();
assert.equal(closeNotifications, 1, 'A queued close cannot announce a second dismissal during a new decode.');
assert.equal(handoffs, 1, 'Old cleanup cannot release the newly pressed thumbnail.');
lifecycle.opening = false;
lifecycle.onClose();
assert.equal(closeNotifications, 1, 'Completed cleanup is idempotent even without another open.');
assert.equal(lifecycle.dialog.open, false);
assert.equal(await lifecycle.load(0), firstDecoded);
await lifecycle.load(1);
assert.equal(decodes, 5, 'Ordinary preloading reuses the cached request; fresh presentation checks readiness separately.');
for (let i = 5; i < 12; i++) {
  await lifecycle.load(i);
  assert.equal(lifecycle.decoded.size, 5, 'The warm cache never grows beyond five photos.');
}

// Interrupted detail requests try the alternate encoding. If both fail, a
// later tap gets another chance without flushing successful cache entries.
const attempts = [];
let failingSources = new Set(['photo-0', 'photo-0.jpg']);
lifecycle.Image = class {
  getAttribute(name) { return this[name]; }
  decode() {
    attempts.push(this.src);
    return failingSources.has(this.src) ? Promise.reject(new Error('interrupted')) : Promise.resolve();
  }
};
assert.equal(await lifecycle.load(0), null);
assert.ok(!lifecycle.decoded.has(0));
failingSources.delete('photo-0.jpg');
assert.equal((await lifecycle.load(0)).src, 'photo-0.jpg');
assert.deepEqual(attempts, ['photo-0', 'photo-0.jpg', 'photo-0', 'photo-0.jpg']);
lifecycle.photographs[2].image.getAttribute = () => 'photo-2.jpg';
assert.equal((await lifecycle.load(2)).src, 'photo-2.jpg');

// A warm reopen must obtain new decode readiness. The old resolved promise
// outlives the bitmap's presentation guarantee after the image is detached.
{
  const requests = [], images = [], sourceWrites = [];
  const thumbnail = { ...simpleElement(), getBoundingClientRect: () => ({ left: 24, top: 200, width: 250, height: 180 }) };
  const readiness = {
    dialog: { ...simpleElement(), open: false, dataset: {}, append() {}, contains: () => false },
    closing: false, opening: false, selected: -1, described: -1, prepared: -1, openVersion: 0, frame: 0,
    photographs: [{ print: thumbnail, src: 'photo-0.webp', fallbackSrc: 'photo-0.jpg',
      image: { getAttribute: () => 'photo-0.webp' } }],
    decoded: new Map(), panels: new Map(), pageContent: [], openingPanel: null, panelAt: () => ({ element: {} }),
    Image: class {
      constructor() { images.push(this); }
      set src(value) { this.currentSource = value; sourceWrites.push(value); }
      get src() { return this.currentSource; }
      getAttribute(name) { return this[name]; }
      decode() { return new Promise((resolve, reject) => requests.push({ resolve, reject })); }
    },
    position: spring(0), zoom: spring(0), pullX: spring(0), y: spring(0), shade: spring(0),
    press: spring(1), fade: spring(1), ink: spring(0), caption: spring(0),
    settings: { effect: 'page' }, reducedMotion: { matches: false }, gallery: {},
    pressFeedback: { take: () => ({ value: 1, velocity: 0 }) },
    performance: { now: () => 350 }, getComputedStyle: () => ({ opacity: '0', filter: 'none' }),
    document: { activeElement: null }, window: { dispatchEvent() {} }, CustomEvent: class {},
    stage: { classList: { remove() {} }, focus() {} },
    wheelSwipe: { reset() {} }, trackpad: { reset() {} }, wheelGuard: false, background: 'white',
    cancelAnimationFrame() {}, clearOpeningTint() {}, releaseOpening() {}, beforeOpen() {},
    releaseWheelListener() {}, reveal() {}, describe() {}, measure() {}, fadeOpeningTint() {}, wake() {},
    measurePhoto() { return thumbnail.getBoundingClientRect(); },
    reset(state, value) { state.value = state.target = value; state.velocity = 0; },
    presentDialog() { readiness.dialog.open = true; },
    handoff() { thumbnail.style.visibility = ''; readiness.source = null; },
    rendered: 0,
    render() { readiness.rendered++; readiness.selected = 0; readiness.source = thumbnail; thumbnail.style.visibility = 'hidden'; }
  };
  const finishSource = source.match(/  function finishClose\(\) \{[\s\S]*?\n  \}/)[0];
  controllerContext(readiness);
  vm.runInContext(loadSource + '\n' + openSource + '\n' + finishSource, readiness);
  const firstOpen = readiness.open(0, { keyboard: false });
  requests[0].resolve();
  await firstOpen;
  assert.equal(readiness.rendered, 1);
  const originalImage = readiness.decoded.get(0).image;
  readiness.dialog.open = false;
  readiness.finishClose();
  assert.equal(thumbnail.style.visibility, '');
  const secondOpen = readiness.open(0, { keyboard: false });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(readiness.rendered, 1, 'A second open cannot render from an expired cached decode promise.');
  assert.equal(readiness.opening, true, 'The new presentation waits for its own decode result.');
  assert.equal(readiness.dialog.open, false, 'Decoding cannot expose an empty lightbox layer.');
  assert.equal(thumbnail.style.visibility, '', 'The gallery photo stays visible throughout the fresh readiness check.');
  assert.equal(requests.length, 2, 'Reopening requests fresh decode readiness even for a cached image.');
  assert.equal(images.length, 1, 'Fresh decoding retains the existing Image node.');
  assert.deepEqual(sourceWrites, ['photo-0.webp'], 'Reopening does not restart the image request.');
  requests[1].resolve();
  await secondOpen;
  assert.equal(readiness.rendered, 2);
  assert.equal(readiness.decoded.get(0).image, originalImage);
  assert.equal(thumbnail.style.visibility, 'hidden', 'The source transfers only after current decoding succeeds.');
}

// Refresh the successful fallback itself, without reverting to its failed
// original encoding or allocating a replacement node.
const fallbackImage = await lifecycle.load(0);
const beforeRefresh = attempts.length;
assert.equal(await lifecycle.load(0, true), fallbackImage);
assert.deepEqual(attempts.slice(beforeRefresh), ['photo-0.jpg']);
assert.equal(fallbackImage.src, 'photo-0.jpg');

// An older failed readiness check must not change the source or remove the
// entry now owned by a newer tap, even when both checks share one Image.
{
  const requests = [], sourceWrites = [];
  const racing = {
    photographs: [{ src: 'photo.webp', fallbackSrc: 'photo.jpg', image: { getAttribute: () => 'photo.webp' } }],
    decoded: new Map(),
    Image: class {
      set src(value) { this.currentSource = value; sourceWrites.push(value); }
      get src() { return this.currentSource; }
      getAttribute(name) { return this[name]; }
      decode() { return new Promise((resolve, reject) => requests.push({ resolve, reject })); }
    }
  };
  controllerContext(racing);
  vm.runInContext(loadSource, racing);
  const preload = racing.load(0);
  requests[0].resolve();
  const image = await preload;
  const older = racing.load(0, true);
  const newer = racing.load(0, true);
  const newestEntry = racing.decoded.get(0);
  requests[2].resolve();
  assert.equal(await newer, image);
  requests[1].reject(new Error('superseded decode'));
  assert.equal(await older, null);
  assert.equal(racing.decoded.get(0), newestEntry, 'The old rejection cannot evict the current readiness entry.');
  assert.deepEqual(sourceWrites, ['photo.webp'], 'The old rejection cannot replace the new image with a fallback request.');
  assert.equal(requests.length, 3, 'Superseded failures cannot start another decode.');
}

const wheelSource = source.match(/  function handleWheel\(event\) \{[\s\S]*?\n  \}/)[0];
const wheel = { closing: true, dialog: { open: true }, wheelGuard: false,
  document: { querySelector() { return null; } },
  finishWheel() { wheel.wheelGuard = false; } };
controllerContext(wheel);
vm.runInContext(wheelSource, wheel);
for (const momentum of [undefined, false]) {
  wheel.wheelGuard = momentum === false;
  wheel.handleWheel({ momentum, deltaX: 0, deltaY: 80,
    preventDefault() { throw new Error('Fresh scrolling cannot wait for the return spring.'); } });
  assert.equal(wheel.wheelGuard, false);
}

// Run the actual wheel listener across consecutive physical/inertial phases.
// A diagonal tail of the third sideways flick must not become a vertical pull.
{
  const wheelFunctions = ['reset', 'readPosition', 'stopScroll', 'scrollToPhoto', 'settleVerticalWheel', 'settleWheel', 'finishWheel', 'releaseWheelListener']
    .map(name => source.match(new RegExp('  function ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}'))[0]).join('\n');
  const sequence = {
    dialog: { open: true }, pointer: null, closing: false, wheelGuard: false, wheelPulling: false,
    wheelDragging: false, wheelTimer: 0, nativeScroll: false, coverStarted: -1,
    width: 390, height: 844, stride: 414,
    photographs: Array.from({ length: 12 }, () => ({})),
    position: spring(4), pullX: spring(0), y: spring(0), zoom: spring(1), shade: spring(1), press: spring(1),
    trackpad: createDismissGesture(), wheelSwipe: createWheelSwipe(), wheelDirection: createWheelDirection(),
    clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
    frequency: () => 16, wake() {}, clearTimeout() {}, setTimeout() { return 1; },
    document: { querySelector() { return null; } },
    stage: { scrollLeft: 4 * 414, classList: { add() {}, remove() {} }, scrollTo({ left }) { this.scrollLeft = left; } },
    window: { removeEventListener() {} },
    dismiss() { sequence.closing = true; }, resumeClosing() { sequence.closing = false; return true; }
  };
  controllerContext(sequence);
  vm.runInContext(wheelFunctions + '\n' + wheelSource, sequence);
  function input(dx, dy, momentum, time) {
    let prevented = false;
    sequence.handleWheel({ deltaX: dx, deltaY: dy, deltaMode: 0, momentum, timeStamp: time,
      preventDefault() { prevented = true; }, stopPropagation() {} });
    advanceSpring(sequence.position, .016, 16);
    sequence.stage.scrollLeft = sequence.position.value * sequence.stride;
    return prevented;
  }
  for (const direction of [-1, 1]) for (const onset of [false, true]) {
    sequence.closing = false;
    sequence.finishWheel();
    sequence.reset(sequence.position, 4);
    sequence.stage.scrollLeft = 4 * sequence.stride;
    for (let flick = 0; flick < 3; flick++) {
      const time = flick * 60;
      if (onset) input(2 * direction, 12, false, time);
      input(60 * direction, 3, false, time + 8);
      input(45 * direction, 5, false, time + 16);
      input(2 * direction, flick === 2 ? 120 : 1, true, time + 24);
      input(direction, flick === 2 ? 80 : 0, true, time + 40);
      assert.equal(sequence.closing, false, `Wheel flick ${flick + 1} cannot dismiss from its diagonal momentum tail.`);
      assert.equal(sequence.position.target, 4 + direction * (flick + 1));
      assert.equal(sequence.y.target, 0, 'A horizontal stroke never pulls the image down.');
    }
    input(2, 50, false, 180);
    input(4, 80, false, 196);
    input(0, 80, true, 204);
    assert.equal(sequence.closing, true, 'A fresh deliberate vertical gesture can dismiss immediately after browsing.');
  }

  sequence.closing = false;
  sequence.finishWheel();
  sequence.reset(sequence.position, 4);
  sequence.stage.scrollLeft = 4 * sequence.stride;
  for (let flick = 0; flick < 3; flick++) {
    input(80, 2, undefined, flick * 60);
    assert.equal(input(1, 160, undefined, flick * 60 + 16), true,
      'The native-scrolling fallback consumes a sideways gesture\'s vertical tail.');
    assert.equal(sequence.closing, false, 'Native scrolling cannot switch a repeated sideways flick to dismissal.');
  }
  sequence.finishWheel();
  input(0, 160, undefined, 400);
  assert.equal(sequence.closing, true, 'The existing quiet boundary releases the fallback direction lock.');
}
const resizeSource = source.match(/  window.addEventListener\('resize', function\(\) \{[\s\S]*?\n  \}, \{ passive: true \}\);/)?.[0];
const resizing = { dialog: { open: true, clientWidth: 390 }, closing: true, width: 390,
  pointer: null, touchInput: { matches: true }, zoom: spring(.7, .3),
  window: { addEventListener(type, callback) { resizing.resize = callback; } },
  reset(state, value) { state.value = state.target = value; state.velocity = 0; },
  measure() { resizing.measures = (resizing.measures || 0) + 1; }, wake() {} };
controllerContext(resizing);
vm.runInContext(resizeSource, resizing);
resizing.resize();
assert.equal(resizing.measures, undefined, 'Safari toolbar movement must not remeasure a running return.');
resizing.closing = false;
resizing.pointer = { axis: 'y' };
resizing.resize();
assert.equal(resizing.measures, undefined, 'Toolbar movement during a held pull must not move the image frame.');
assert.equal(resizing.zoom.value, .7, 'Resizing must not jump an interrupted opening to full size.');
assert.equal(resizing.zoom.velocity, .3, 'A held gesture retains its spring velocity.');
resizing.pointer = null;
resizing.resize();
assert.equal(resizing.measures, undefined, 'Height-only mobile resizes also stay stable between gestures.');
resizing.dialog.clientWidth = 844;
resizing.resize();
assert.equal(resizing.measures, 1, 'An actual orientation change still updates the lightbox.');
resizing.width = 844;
resizing.zoom.value = .7;
resizing.resize();
assert.equal(resizing.measures, 1, 'Touch tablets retain their frame when only browser chrome changes height.');
resizing.touchInput.matches = false;
resizing.resize();
assert.equal(resizing.measures, 2, 'Desktop window height changes still update the lightbox.');
assert.equal(resizing.zoom.value, 1);
resizing.pointer = { axis: 'y' };
resizing.resize();
assert.equal(resizing.measures, 2, 'A held pointer also keeps its frame on desktop.');
console.log('Detail checks passed: immediate native scrolling, same/different photo interruption, queued close safety, last-tap-wins decoding, captions, and unclipped return.');
