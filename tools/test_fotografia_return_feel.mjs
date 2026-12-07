import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { advanceSpring, dismissalOpacity, sampleVelocity, shouldDismissPull, swipeTarget, retargetReturn } from '../public/js/fotografia-motion.js';

const source = await fs.readFile(new URL('../public/js/fotografia-detail.js', import.meta.url), 'utf8');

// These controller tests advance the canonical spring clock themselves. The
// independent compositor suite verifies its optional presentation animations.
function controllerContext(context) {
  context.syncMotion ??= () => {};
  context.syncCompositor ??= () => {};
  context.clearCompositor ??= () => {};
  return vm.createContext(context);
}

function extract(name) {
  const body = source.match(new RegExp('  function ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}'))?.[0];
  assert.ok(body, 'The detail controller exposes ' + name + ' for this regression.');
  return body;
}
const spring = (value, velocity = 0, target = value) => ({ value, velocity, target });
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const tickFunctions = ['reset', 'frequency', 'tick'].map(extract).join('\n');

function returning({ x = 80, y = 150, vx = 600, vy = 1000, reduced = false } = {}) {
  const context = {
    position: spring(2), zoom: spring(1, 0, 0), pullX: spring(x, vx, 0), y: spring(y, vy, 0),
    shade: spring(.8, 0, 0), press: spring(1), fade: spring(1), ink: spring(1), caption: spring(1),
    closing: true, returning: true, closingStarted: 0,
    previousTime: 0, frame: 0, width: 390, height: 844, pointer: null, wheelDragging: false, nativeScroll: false,
    touchInput: { matches: true }, reducedMotion: { matches: reduced },
    openingEffect: 'page', exposureIndex: 2, described: 2, coverStarted: -1, revealStarted: -1,
    clamp, advanceSpring, requestAnimationFrame() { return 1; },
    render() {}, revealReturnedCaption() { context.firstTitleAt ??= context.previousTime; },
    dialog: { open: true, close() { context.dialog.open = false; } },
    finishClose() { context.finished = true; }
  };
  context.states = ['position', 'zoom', 'pullX', 'y', 'shade', 'press', 'fade', 'ink', 'caption'].map(key => context[key]);
  controllerContext(context);
  vm.runInContext(tickFunctions, context);
  return context;
}

// Advance the real detail loop with real displacement and velocity, rather
// than setting scale by hand while leaving the other return springs idle.
for (const fps of [30, 60, 120]) {
  for (const release of [{}, { x: -80, y: 300, vx: -500, vy: 2000 }]) {
    const context = returning(release);
    let lowestY = Infinity, lowestZoom = Infinity, finishAt = 0;
    const samples = [];
    for (let frame = 1; frame <= fps * 2; frame++) {
      const seconds = frame / fps;
      context.tick(seconds * 1000);
      lowestY = Math.min(lowestY, context.y.value);
      lowestZoom = Math.min(lowestZoom, context.zoom.value);
      samples.push({ seconds, y: context.y.value, x: context.pullX.value });
      assert.ok(context.shade.value >= 0 && context.shade.value <= 1, 'Backdrop opacity stays valid during rebound.');
      if (frame === Math.round(fps * .3)) {
        assert.ok(Math.abs(context.y.value) < 12, 'The photo approaches its landing gently within 300 ms after a realistic flick.');
        assert.ok(Math.abs(context.pullX.value) < 3, 'Diagonal drift lands with the vertical return.');
      }
      if (frame === Math.round(fps * .4)) {
        assert.ok(Math.abs(context.y.value) < 3 && Math.abs(context.pullX.value) < 2,
          'The gentler return is within three pixels of its landing by 400 ms.');
      }
      if (context.finished) { finishAt = seconds; break; }
    }
    assert.ok(lowestY < -.1 && lowestY > -3, 'Vertical motion has a small continuous rebound, without clipping at zero.');
    assert.ok(lowestZoom < -.001 && lowestZoom > -.01, 'Scale rebound stays below one percent.');
    assert.ok(finishAt > .3 && finishAt < 1.1, 'The visual return finishes without the previous long tail.');
    assert.equal(context.y.value, 0);
    assert.equal(context.pullX.value, 0);
    assert.equal(context.zoom.value, 0);
    assert.equal(context.dialog.open, false);
    assert.ok(context.firstTitleAt >= 220 && context.firstTitleAt <= 280,
      'Following titles remain hidden through release and enter during the final glide.');
    // Every sample must be finite, including the overshoot frames.
    assert.ok(samples.every(sample => Number.isFinite(sample.y) && Number.isFinite(sample.x)));
  }
}

// The same physical pull must uncover the same amount of gallery in either
// orientation. Exercise actual pointer handlers and renderer, including scale.
function pulled(width, height, distance, timeFactor = 1) {
  const context = returning({ x: 0, y: 0, vx: 0, vy: 0 });
  Object.assign(context, { width, height, stride: width + 24,
    closing: false, returning: false, sampleVelocity, dismissalOpacity,
    wake() {}, stopScroll() {}, select() {}, exposureProgress() { return 1; },
    settings: { red: false }, returnPanel: null, openingPanel: null, returnedCaption: null,
    stage: {}, backdrop: { style: {} }, track: { style: {} },
    close: { style: {} }, info: { style: {} }, decoded: new Map() });
  context.dialog.style = {};
  context.zoom.value = context.zoom.target = context.shade.value = context.shade.target = 1;
  context.photographs = Array.from({ length: 5 }, () => ({ ratio: .75 }));
  context.panels = new Map(Array.from({ length: 5 }, (_, index) => [index, {
    width: 300, centerY: height / 2, print: { style: {} },
    element: { style: {}, setAttribute() {} }, image: { style: {} }
  }]));
  context.panelAt = index => context.panels.get(index);
  context.origin = { index: 2, rect: { left: width / 2 - 150, top: height / 2 - 112.5,
    bottom: height / 2 + 112.5, width: 300, height: 225 } };
  vm.runInContext(['beginGesture', 'moveGesture', 'positionReturnedCaption', 'render'].map(extract).join('\n'), context);
  context.beginGesture(100, 100, 0, 1, 'touch', 2);
  for (const [dx, fraction, time] of [[10, .2, 20], [20, .6, 50], [30, 1, 80]]) {
    context.moveGesture(100 + dx, 100 + distance * fraction, time * timeFactor);
  }
  context.render(80 * timeFactor);
  context.renderedScale = () => Number(context.panels.get(2).print.style.transform.match(/scale\(([^)]+)\)/)[1]);
  return context;
}

// A short flick after a stationary press must arc in the rendered image, not
// merely in the raw pull state: zoom also pulls its center toward the thumbnail.
// Exercise the actual release and dismissal with a thumbnail well above it.
function flickAfterHold(width, height, distance = 40) {
  const context = pulled(width, height, 0);
  for (const [name, value] of Object.entries({ position: 2, zoom: 1, pullX: 0, y: 0, shade: 1 })) {
    context.reset(context[name], value);
  }
  context.photographs.forEach(photo => { photo.print = { style: {} }; });
  const gallery = {};
  const rect = { left: width / 2 - 90, right: width / 2 + 90,
    top: height / 2 - 350 - 67.5, bottom: height / 2 - 350 + 67.5, width: 180, height: 135 };
  Object.assign(context, { opening: false, selected: 2, source: null,
    settings: { effect: 'page', red: false }, gallery, focusReturn: gallery,
    window: { scrollY: 0 }, performance: { now: () => 84 },
    retargetReturn, shouldDismissPull, swipeTarget,
    wheelSwipe: { reset() {} }, trackpad: { lock() {} },
    releaseOpening() {}, releaseDialog() {}, holdReturnedCaption() {}, restoreSource() {},
    prepareGallery() { return rect; },
    liftReturn(index) { context.returnPanel = { panel: context.panels.get(index), scroll: 0, lastScroll: 0 }; },
    scrollToPhoto(index) { context.position.target = index; } });
  context.stage.hasPointerCapture = () => false;
  vm.runInContext(['dismiss', 'endGesture'].map(extract).join('\n'), context);
  context.renderedBounds = () => {
    const panel = context.panels.get(2);
    const [, x, y] = panel.element.style.transform.match(/translate3d\(([^p]+)px,([^p]+)px,0\)/).map(Number);
    const [, dx, dy, scale] = panel.print.style.transform.match(/translate3d\(([^p]+)px,([^p]+)px,0\) scale\(([^)]+)\)/).map(Number);
    return { x: width / 2 + x + dx, y: panel.centerY + y + dy,
      bottom: panel.centerY + y + dy + panel.width * .75 * scale / 2, width: panel.width * scale };
  };
  context.beginGesture(100, 100, 0, 1, 'touch', 2);
  context.moveGesture(100, 100, 60);
  context.moveGesture(112, 100 + distance, 76);
  context.render(76);
  const before = context.renderedBounds();
  context.endGesture(84, false, 112, 100 + distance);
  context.render(84);
  const after = context.renderedBounds();
  assert.equal(context.closing, true, 'The actual quick-flick release commits its return.');
  for (const key of Object.keys(before)) assert.equal(after[key], before[key],
    'Retargeting preserves the rendered ' + key + ' at the moment the finger lifts.');
  context.previousTime = 84;
  return context;
}
for (const fps of [30, 60, 120]) {
  for (const [width, height] of [[834, 1194], [1194, 834]]) {
    const context = flickAfterHold(width, height);
    assert.ok(context.y.velocity > 1600 && context.y.velocity < 1700,
      'Time spent stationary does not dilute the short flick\'s release velocity.');
    const released = context.renderedBounds();
    let centerArc = 0, edgeArc = 0;
    for (let frame = 1; frame <= fps; frame++) {
      context.tick(84 + frame * 1000 / fps);
      const bounds = context.renderedBounds();
      centerArc = Math.max(centerArc, bounds.y - released.y);
      edgeArc = Math.max(edgeArc, bounds.bottom - released.bottom);
      if (frame === 1) assert.ok(bounds.y > released.y + 3,
        'The rendered photo continues with the flick before turning toward a distant thumbnail.');
      if (context.finished) break;
    }
    assert.ok(centerArc > 3 && centerArc < 20 && edgeArc < centerArc,
      'The rendered center has a bounded natural arc.');
    if (fps >= 60) assert.ok(edgeArc > 0,
      'The visible lower edge also carries through the flick before returning.');
    assert.equal(context.finished, true, 'The arc still settles without a long tail.');
    const landed = context.renderedBounds();
    assert.ok(Math.abs(landed.y - (height / 2 - 350)) < 1e-9);
    assert.equal(landed.width, 180);
  }
}
{
  const pair = [flickAfterHold(834, 1194, 200), flickAfterHold(1194, 834, 200)];
  assert.equal(pair[0].y.velocity, pair[1].y.velocity,
    'Even a very fast flick keeps the same release velocity when the iPad rotates.');
  assert.equal(pair[0].pullX.velocity, pair[1].pullX.velocity);
}

for (const [short, long] of [[834, 1194], [1024, 1366], [390, 844]]) {
  for (const distance of [150, 200, 300]) {
    const portrait = pulled(short, long, distance), landscape = pulled(long, short, distance);
    for (const name of ['shade', 'y', 'pullX']) {
      assert.equal(portrait[name].value, landscape[name].value,
        name + ' follows physical distance rather than the short landscape height.');
      assert.equal(portrait[name].velocity, landscape[name].velocity,
        name + ' retains identical release velocity after rotating.');
    }
    portrait.tick(96); landscape.tick(96);
    assert.equal(portrait.ink.target, landscape.ink.target, 'Lightbox UI fades by the same physical distance in either orientation.');
    assert.equal(portrait.renderedScale(), landscape.renderedScale(),
      'Actual rendered shrink has the same distance basis as backdrop opacity.');
    for (const factor of [.5, 2]) {
      const anotherSpeed = pulled(long, short, distance, factor);
      assert.equal(anotherSpeed.shade.value, landscape.shade.value,
        'Moving faster or slower to the same distance never changes gallery visibility.');
      assert.equal(anotherSpeed.renderedScale(), landscape.renderedScale());
    }
    const held = landscape.shade.value;
    for (let time = 96; time <= 496; time += 16) landscape.tick(time);
    assert.equal(landscape.shade.value, held,
      'Holding a pull at a fixed distance cannot start a timed gallery reveal.');
    for (const fps of [30, 60, 120]) {
      const pair = [pulled(short, long, distance), pulled(long, short, distance)];
      for (const context of pair) {
        context.pointer = null;
        context.closing = context.returning = true;
        context.closingStarted = context.previousTime = 80;
        context.zoom.target = context.y.target = context.pullX.target = context.shade.target = 0;
        const limit = context.frequency(context.shade) * context.shade.value;
        context.shade.velocity = clamp(context.shade.velocity, -limit, limit);
      }
      const releaseCover = pair[0].shade.value;
      for (let frame = 1; frame <= fps; frame++) {
        for (const context of pair) if (!context.finished) context.tick(80 + frame * 1000 / fps);
        assert.equal(pair[0].shade.value, pair[1].shade.value,
          'Inherited cover and its committed return remain identical after rotation.');
        assert.equal(pair[0].shade.velocity, pair[1].shade.velocity);
        if (frame === 1) assert.ok(pair[0].shade.value < releaseCover,
          'Committed return starts naturally, without an artificial time delay.');
        if (pair.every(context => context.finished)) break;
      }
      assert.ok(pair.every(context => context.finished), 'Both orientations finish the same return cleanly.');
    }
  }
}

// The release threshold uses the same distance basis as the visuals: a
// slow 130px pull cannot unexpectedly dismiss merely because an iPad rotated.
for (const [short, long] of [[834, 1194], [1024, 1366]]) {
  for (const distance of [80, 130, 150]) {
    const pair = [pulled(short, long, distance, 3), pulled(long, short, distance, 3)];
    for (const context of pair) {
      context.shouldDismissPull = shouldDismissPull;
      context.swipeTarget = swipeTarget;
      context.stage.hasPointerCapture = () => false;
      context.scrollToPhoto = index => { context.position.target = index; };
      context.dismiss = () => { context.dismissed = true; context.closing = context.returning = true; };
      vm.runInContext(extract('endGesture'), context);
      context.endGesture(500, false, 130, 100 + distance);
    }
    assert.equal(!!pair[0].dismissed, distance === 150);
    assert.equal(!!pair[1].dismissed, !!pair[0].dismissed,
      'The same deliberate pull reaches the same release decision in either orientation.');
  }
}

// Safari toolbar height changes do not remeasure a held touch frame. The
// normalizer must use the controller's captured width/height, not live chrome.
{
  const context = pulled(834, 1194, 200);
  const before = context.shade.value;
  context.dialog.clientWidth = 834;
  context.dialog.clientHeight = 1050;
  context.window = { addEventListener(type, callback) { context.resize = callback; } };
  context.measure = () => { throw new Error('Toolbar-only resize must preserve the gesture frame.'); };
  const resizeSource = source.match(/  window.addEventListener\('resize', function\(\) \{[\s\S]*?\n  \}, \{ passive: true \}\);/)?.[0];
  assert.ok(resizeSource);
  vm.runInContext(resizeSource, context);
  context.resize();
  context.moveGesture(130, 300, 96);
  assert.equal(context.height, 1194);
  assert.equal(context.shade.value, before, 'Toolbar movement cannot uncover more of the grid.');
}

// The actual press and movement handlers must leave text present until the
// photograph moves. A stationary finger or small uncommitted jitter is not a drag.
for (const fps of [30, 60, 120]) {
  for (const axis of ['x', 'y']) {
    const context = returning({ x: 0, y: 0, vx: 0, vy: 0 });
    context.closing = context.returning = false;
    context.zoom.value = context.zoom.target = context.shade.value = context.shade.target = 1;
    context.stride = 414;
    context.photographs = Array.from({ length: 5 }, () => ({}));
    context.sampleVelocity = sampleVelocity;
    context.dismissalOpacity = dismissalOpacity;
    context.stopScroll = context.wake = () => {};
    vm.runInContext(extract('beginGesture') + '\n' + extract('moveGesture'), context);
    context.beginGesture(100, 200, 0, 1, 'touch', 2);
    for (let frame = 1; frame <= fps / 5; frame++) {
      context.tick(frame * 1000 / fps);
      assert.equal(context.caption.value, 1, 'Press-down alone cannot fade the title.');
      assert.equal(context.caption.target, 1);
    }
    context.moveGesture(103, 204, 210);
    context.tick(216);
    assert.equal(context.pointer.axis, null);
    assert.equal(context.caption.value, 1, 'Small finger jitter keeps both photo and text unchanged.');
    context.moveGesture(axis === 'x' ? 135 : 103, axis === 'y' ? 240 : 204, 225);
    context.tick(233);
    assert.equal(context.pointer.axis, axis);
    assert.equal(context.caption.target, 0, 'The title fades once horizontal or vertical image movement starts.');
    assert.ok(context.caption.value < 1);
  }
}

// The opening uses the same real loop: it responds promptly and has a
// restrained rebound, while returning to an exact stable resting transform.
for (const fps of [30, 60, 120]) {
  const context = returning({ x: 0, y: 0, vx: 0, vy: 0 });
  context.closing = context.returning = false;
  context.zoom.value = 0; context.zoom.target = 1;
  context.shade.value = 0; context.shade.target = 1;
  let peak = 0;
  for (let frame = 1; frame <= fps; frame++) {
    context.tick(frame * 1000 / fps);
    peak = Math.max(peak, context.zoom.value);
    const coverLead = context.shade.value - clamp(context.zoom.value, 0, 1);
    assert.ok(coverLead >= 0 && coverLead < .065,
      'The opening backdrop clears the grid slightly ahead of the photo, without an abrupt fade.');
    if (frame === Math.round(fps * .1)) assert.ok(coverLead > .04,
      'The opening fade is modestly faster than the photo motion.');
    if (frame === Math.round(fps * .2)) assert.ok(context.zoom.value > .95,
      'Opening reaches the full-size neighborhood promptly, without a sluggish ramp.');
  }
  assert.ok(peak > 1.01 && peak < 1.02, 'Opening has a small visible rebound.');
  assert.equal(context.zoom.value, 1);
  assert.equal(context.zoom.velocity, 0);
}

// Reduced motion completes in one frame, with no bounce or delayed cleanup.
{
  const context = returning({ reduced: true });
  context.tick(16);
  assert.equal(context.finished, true);
  assert.equal(context.zoom.value, 0);
  assert.equal(context.y.value, 0);
  assert.equal(context.pullX.value, 0);
}

// While the finger owns a vertical pull, the loop must preserve the actual
// input position and velocity instead of adding a spring lag to the gesture.
{
  const context = returning();
  context.closing = context.returning = false;
  context.pointer = { axis: 'y' };
  context.zoom = context.states[1] = spring(.8);
  const before = { x: context.pullX.value, y: context.y.value, vx: context.pullX.velocity, vy: context.y.velocity };
  context.tick(16);
  assert.deepEqual({ x: context.pullX.value, y: context.y.value, vx: context.pullX.velocity, vy: context.y.velocity }, before);
}

// Position the real gallery caption using the exact scaled image rectangle.
// The supplied scale includes press and pull shrink; offsets include both the
// carousel displacement and diagonal pointer travel.
{
  const positionCaption = extract('positionReturnedCaption');
  const context = {
    returnedCaption: { style: {} }, closing: true, returning: true,
    width: 390, pullX: spring(27), y: spring(112),
    photographs: [{ ratio: .75 }], origin: { index: 0, rect: { left: 86, top: 410, bottom: 597.5, width: 250 } }
  };
  controllerContext(context);
  vm.runInContext(positionCaption, context);
  const panel = { width: 342, centerY: 350 };
  for (const frame of [
    { scale: .92, dx: 14, dy: 38, offset: -22 },
    { scale: .72, dx: -8, dy: 126, offset: 0 },
    { scale: 250 / 342, dx: 16, dy: 153.75, offset: 0, landed: true }
  ]) {
    if (frame.landed) { context.y.value = 0; context.pullX.value = 0; }
    context.positionReturnedCaption(panel, frame.scale, frame.dx, frame.dy, frame.offset);
    const translate = context.returnedCaption.style.translate.split(/\s+/).map(Number.parseFloat);
    const expectedLeft = context.width / 2 + frame.dx + context.pullX.value + frame.offset - panel.width * frame.scale / 2;
    const expectedBottom = panel.centerY + frame.dy + context.y.value + panel.width * .75 * frame.scale / 2;
    assert.ok(Math.abs(context.origin.rect.left + translate[0] - expectedLeft) < 1e-9,
      'The caption tracks the current left edge, including diagonal motion.');
    assert.ok(Math.abs(context.origin.rect.bottom + translate[1] - expectedBottom) < 1e-9,
      'The caption stays below the current image, including its actual scaled height.');
    if (frame.landed) assert.ok(translate.every(value => Math.abs(value) < 1e-9), 'The caption lands at its unchanged gallery position.');
  }
  const before = context.returnedCaption.style.translate;
  context.closing = false;
  context.positionReturnedCaption(panel, 1, 0, 0, 0);
  assert.equal(context.returnedCaption.style.translate, before, 'Caption following belongs only to a committed return.');
  context.returnedCaption = null;
  assert.doesNotThrow(() => context.positionReturnedCaption(panel, 1, 0, 0, 0));
}

// Keep the gallery covered during a modest pull on phones and iPads.
// The same deliberately late curve applies regardless of pointer or hover.
for (const viewport of [667, 844, 1024, 1194, 1366]) {
  assert.equal(dismissalOpacity(viewport * .08, viewport), 1);
  assert.ok(dismissalOpacity(viewport * .15, viewport) > .96,
    'A small pull must not expose a distracting gallery behind the photo.');
  assert.equal(dismissalOpacity(-100, viewport), 1);
  assert.equal(dismissalOpacity(viewport, viewport), 0);
}
assert.ok(dismissalOpacity(150, 1024) > .96, 'An iPad 150px pull keeps more than96% cover.');
assert.ok(dismissalOpacity(200, 1024) > .90, 'An iPad 200px pull keeps more than90% cover.');
assert.ok(dismissalOpacity(150, 1194) > .98, 'Large iPads preserve the quieter reveal.');
console.log('Return feel checks passed: real diagonal flicks, continuous rebound, direct finger tracking, following captions, orientation-independent phone/iPad gallery reveal, and reduced motion.');
