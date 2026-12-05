import assert from 'node:assert/strict';
import { connectPhotoInput } from '../public/js/fotografia-input.js';

function setup(scrollEnd = true) {
  const room = new EventTarget(), window = new EventTarget();
  room.ownerDocument = new EventTarget();
  room.closest = selector => selector === '[inert]' && room.blocked ? room : null;
  window.scrollX = window.scrollY = 0;
  if (scrollEnd) window.onscrollend = null;
  const opened = [], preloaded = [];
  const prints = Array.from({ length: 3 }, () => ({
    closest() { return this; },
    setPointerCapture(id) { this.capture = id; }
  }));
  Object.assign(globalThis, { window });
  connectPhotoInput(room, prints.map(print => ({ print })), {
    open(index, options) { opened.push({ index, ...options }); },
    preload(index) { preloaded.push(index); }
  });
  function send(type, index = 0, properties = {}) {
    const event = new Event(type, { cancelable: true });
    Object.defineProperty(event, 'target', { value: prints[index] });
    Object.assign(event, { pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0,
      clientX: 120, clientY: 400, detail: 1 }, properties);
    if (type === 'pointerdown') {
      const capture = new Event(type);
      Object.assign(capture, { isPrimary: event.isPrimary });
      room.ownerDocument.dispatchEvent(capture);
    }
    room.dispatchEvent(event);
    return event;
  }
  return { room, window, prints, opened, preloaded, send };
}

// A lightbox tap can generate a click on the exposed thumbnail after closing.
// Its next genuine press is accepted even when it lands on that same photo.
for (const pointerType of ['touch', 'mouse', 'pen']) {
  const test = setup();
  test.room.blocked = true;
  const down = new Event('pointerdown');
  Object.assign(down, { isPrimary: true, pointerType });
  test.room.ownerDocument.dispatchEvent(down);
  assert.equal(test.send('click', 1, { detail: 0 }).defaultPrevented, true);
  assert.equal(test.send('click', 1, { ctrlKey: true }).defaultPrevented, true);
  test.room.blocked = false;
  assert.equal(test.send('click', 1, { pointerId: undefined, pointerType: undefined }).defaultPrevented, true);
  assert.deepEqual(test.opened, []);
  test.send('pointerdown', 1, { pointerType });
  test.send('pointerup', 1, { pointerType });
  test.send('click', 1, { pointerType });
  assert.deepEqual(test.opened.map(photo => photo.index), [1]);
}

// The reported boundary: a valid touch ends after dismissal completed, but
// the browser does not produce a click. Activation must still happen once.
{
  const test = setup();
  test.send('pointerdown');
  assert.deepEqual(test.preloaded, [], 'A finger landing on a print must not decode a lightbox image.');
  assert.equal(test.opened.length, 0, 'Touch press waits for release to open.');
  assert.equal(test.prints[0].capture, 1, 'The permanent thumbnail owns the touch across the handoff.');
  test.send('pointerup');
  assert.deepEqual(test.opened, [{ index: 0, keyboard: false }], 'A completed tap does not depend on a later click.');
  test.send('lostpointercapture');
  assert.equal(test.send('click').defaultPrevented, true);
  assert.equal(test.opened.length, 1, 'The compatibility click cannot double-open.');
  test.send('pointerdown', 1, { pointerId: 2 });
  test.send('pointerup', 1, { pointerId: 2 });
  test.send('click', 1, { pointerId: 2 });
  assert.deepEqual(test.opened.map(photo => photo.index), [0, 1], 'A different photo accepts the very next tap.');
}

// Safari versions that synthesize MouseEvent clicks have no pointer ID.
{
  const test = setup();
  test.send('pointerdown'); test.send('pointerup');
  test.send('click', 0, { pointerId: undefined, pointerType: undefined });
  assert.equal(test.opened.length, 1);
}

// Touch movement, scrolling, pinch, long-press and cancellation retain their
// native behavior. A swipe out and back must not turn into a tap on release.
for (const cancel of ['move', 'release-move', 'pointercancel', 'lostpointercapture', 'scroll', 'blur', 'pagehide', 'contextmenu', 'multitouch']) {
  const test = setup();
  test.send('pointerdown');
  if (cancel === 'move') {
    test.send('pointermove', 0, { clientY: 425 });
    test.send('pointermove', 0, { clientY: 400 });
  } else if (['scroll', 'blur', 'pagehide'].includes(cancel)) {
    if (cancel === 'scroll') test.window.scrollY += 20;
    test.window.dispatchEvent(new Event(cancel));
  }
  else if (cancel === 'multitouch') test.send('pointerdown', 0, { isPrimary: false, pointerId: 2 });
  else if (cancel !== 'release-move') test.send(cancel);
  const up = test.send('pointerup', 0, cancel === 'release-move' ? { clientY: 425 } : {});
  test.send('click');
  assert.equal(test.opened.length, 0, cancel + ' must not open a photograph.');
  assert.deepEqual(test.preloaded, [], cancel + ' must not preload a full-size image.');
  assert.equal(up.defaultPrevented, false, 'Touch handling never blocks native scrolling or zoom.');
  test.send('pointerdown'); test.send('pointerup');
  assert.equal(test.opened.length, 1, 'A cancelled gesture cannot swallow the next valid tap.');
}

// Dismissal can finish moving Safari's bars or deliver a queued scroll event
// after the next tap starts. Neither is movement of this finger or this page.
{
  const test = setup();
  test.send('pointerdown', 0, { screenX: 120, screenY: 450 });
  test.window.dispatchEvent(new Event('scroll'));
  test.send('pointermove', 0, { screenX: 122, screenY: 451, clientY: 460 });
  test.send('pointerup', 0, { screenX: 122, screenY: 451, clientY: 460 });
  assert.equal(test.opened.length, 1, 'Viewport movement and a queued old scroll do not cancel a stationary finger.');
}

// Reproduce two native phases: the browser takes a pan, then another finger
// lands on a thumbnail during its inertial tail. There need not be any scroll
// event or pointer movement between that second finger-down and finger-up.
for (const reportsEnd of [true, false]) {
  const test = setup(reportsEnd);
  function nativePan() {
    const event = new Event('pointercancel');
    Object.assign(event, { pointerType: 'touch', isPrimary: true });
    test.window.dispatchEvent(event);
    test.window.scrollY += 120;
    test.window.dispatchEvent(new Event('scroll'));
  }
  nativePan();
  const down = test.send('pointerdown');
  assert.deepEqual(test.preloaded, [], 'A braking touch does not start decoding a photo.');
  assert.equal(down.cancelBubble, true, 'The document press animation never sees the braking touch.');
  assert.equal(down.defaultPrevented, false, 'The browser still controls the scroll.');
  assert.equal(test.prints[0].capture, undefined);
  test.send('pointerup'); test.send('click');
  assert.deepEqual(test.opened, [], 'Releasing the brake cannot open a lightbox.');
  test.send('pointerdown'); test.send('pointerup');
  assert.deepEqual(test.opened.map(photo => photo.index), [0], 'The very next tap opens immediately.');
  nativePan();
  if (reportsEnd) test.window.dispatchEvent(new Event('scrollend'));
  else await new Promise(resolve => setTimeout(resolve, 140));
  test.send('pointerdown', 1); test.send('pointerup', 1);
  assert.deepEqual(test.opened.map(photo => photo.index), [0, 1], 'A naturally settled pan accepts the first tap.');
}
{
  const test = setup();
  test.window.scrollY = 400;
  test.window.dispatchEvent(new Event('scroll'));
  test.send('pointerdown'); test.send('pointerup');
  assert.equal(test.opened.length, 1, 'Programmatic gallery positioning never consumes a tap.');
}

// Keyboard, assistive technology, mouse clicks and modified links stay native.
{
  const test = setup();
  test.send('pointerdown'); test.send('pointerup');
  test.send('click', 0, { detail: 0, pointerId: -1, pointerType: '' });
  assert.equal(test.opened.at(-1).keyboard, true);
  test.send('pointerdown', 1, { pointerType: 'mouse' });
  test.send('pointerup', 1, { pointerType: 'mouse' });
  assert.deepEqual(test.preloaded, [1], 'Mouse input still preloads the print on press.');
  assert.equal(test.opened.length, 2, 'Mouse opens on click, not pointerup.');
  test.send('click', 1, { pointerType: 'mouse' });
  assert.equal(test.opened.at(-1).index, 1);
  assert.equal(test.send('click', 2, { ctrlKey: true }).defaultPrevented, false);
  assert.equal(test.send('click', 2, { button: 1 }).defaultPrevented, false);
  assert.equal(test.opened.length, 3, 'Modified links keep browser navigation.');
}

console.log('Photo input checks passed: missing compatibility click, single activation, immediate retap, native scrolling, cancellation, pinch, keyboard and mouse.');
