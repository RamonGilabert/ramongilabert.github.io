import assert from 'node:assert/strict';
import { connectPressFeedback } from '../public/js/press.js';
import { advanceSpring } from '../public/js/fotografia-motion.js';

function setup(reduced = false) {
  const document = new EventTarget(), window = new EventTarget(), motion = new EventTarget();
  motion.matches = reduced;
  let now = 0, id = 0;
  const frames = new Map();
  Object.assign(globalThis, { document, window, performance: { now: () => now },
    requestAnimationFrame(callback) { frames.set(++id, callback); return id; },
    cancelAnimationFrame(id) { frames.delete(id); } });
  const feedback = connectPressFeedback(motion);
  return { document, window, motion, frames, feedback,
    step(ms = 16) {
      now += ms;
      const callbacks = [...frames.values()]; frames.clear();
      callbacks.forEach(callback => callback(now));
    },
    settle() { for (let i = 0; frames.size && i < 100; i++) this.step(); assert.equal(frames.size, 0); }
  };
}

function element(photo = false) {
  const styles = new Map();
  return { tagName: 'A', closest() { return this; }, matches: () => photo,
    style: { setProperty: (name, value) => styles.set(name, String(value)), removeProperty: name => styles.delete(name) },
    get scale() { return Number(styles.get('--press-scale') ?? 1); } };
}
function send(target, type, element, properties = {}) {
  const event = new Event(type);
  Object.defineProperty(event, 'target', { value: element });
  Object.assign(event, { isPrimary: true, button: 0, pointerId: 1, clientX: 20, clientY: 20 }, properties);
  target.dispatchEvent(event);
}

for (const photo of [false, true]) {
  const test = setup(), button = element(photo);
  send(test.document, 'pointerdown', button);
  test.step();
  assert.ok(button.scale < 1 && button.scale > .97, 'Press scales progressively, never snapping down.');
  test.settle();
  assert.equal(button.scale, .97);
  assert.equal(test.frames.size, 0, 'A held press has no idle animation loop.');
  send(test.document, 'pointerup', button);
  test.step();
  assert.ok(button.scale > .97 && button.scale < 1, 'Release also follows the spring.');
  test.settle();
  assert.equal(button.scale, 1);
  for (let i = 0; i < 3; i++) {
    send(test.document, 'pointerdown', button);
    test.step();
    assert.ok(button.scale < 1, 'A new press starts even after the previous spring fully settled.');
    send(test.document, 'pointerup', button);
    test.settle();
    assert.equal(button.scale, 1);
  }
}

// Opening takes the live press state, including motion still heading downward.
// The thumbnail loop must stop writing it after the lightbox takes ownership.
{
  const test = setup(), photo = element(true);
  send(test.document, 'pointerdown', photo);
  test.step(32);
  send(test.document, 'pointerup', photo);
  const visible = photo.scale;
  const state = test.feedback.take(photo);
  assert.equal(state.value, visible);
  assert.ok(state.velocity < 0, 'The opening receives the actual press velocity.');
  test.settle();
  assert.equal(photo.scale, 1);
  send(test.document, 'pointerdown', photo);
  test.settle();
  assert.equal(photo.scale, .97, 'Taking a press does not disable later pointer feedback.');
}

// Release and repress retarget the moving spring without resetting its position.
{
  const test = setup(), button = element();
  send(test.document, 'pointerdown', button);
  test.step();
  const down = button.scale;
  send(test.document, 'pointerup', button);
  assert.equal(button.scale, down);
  test.step();
  const up = button.scale;
  send(test.document, 'pointerdown', button);
  assert.equal(button.scale, up);
  assert.equal(test.frames.size, 1, 'Interruption reuses one animation loop.');
  test.settle();
  assert.equal(button.scale, .97);
  send(test.document, 'pointermove', button, { clientY: 50 });
  test.settle();
  assert.equal(button.scale, 1, 'Scrolling or dragging away releases the press.');
}

// While the lightbox returns, native thumbnail input owns the visible layer's
// existing spring. Finishing the return during a held press must be seamless.
{
  const test = setup(), photo = element(true);
  const visible = { value: .989, target: 1, velocity: .16 };
  let wakes = 0;
  const release = test.feedback.bind(photo, visible, () => { wakes++; });
  send(test.document, 'pointerdown', photo);
  assert.equal(visible.target, .97);
  assert.equal(visible.value, .989, 'Retargeting does not reset the visible size.');
  assert.equal(visible.velocity, .16, 'Retargeting preserves the release velocity.');
  assert.equal(wakes, 1);
  assert.equal(test.frames.size, 0, 'The gallery cannot advance a spring owned by the returning layer.');
  advanceSpring(visible, .032, 38);
  const handoff = { ...visible };
  release();
  assert.equal(photo.scale, handoff.value, 'The real thumbnail appears at the held size in the same frame.');
  test.step();
  advanceSpring(handoff, .016, 38);
  assert.equal(photo.scale, handoff.value, 'The gallery continues with the exact incoming velocity.');
  assert.notEqual(visible.value, handoff.value, 'The two owners never advance the same state twice.');
  test.settle();
  assert.equal(photo.scale, .97, 'A held finger stays down across completed dismissal.');
  send(test.document, 'pointerup', photo);
  test.settle();
  assert.equal(photo.scale, 1, 'Release still works after ownership changes.');
}

// Reopening takes ownership directly; a later cleanup cannot create a second
// spring or overwrite the current press. Cancellation uses the same path.
{
  const test = setup(), photo = element(true);
  const visible = { value: .984, target: 1, velocity: -.1 };
  const release = test.feedback.bind(photo, visible, () => {});
  send(test.document, 'pointerdown', photo);
  send(test.document, 'pointercancel', photo);
  assert.equal(visible.target, 1);
  send(test.document, 'pointerdown', photo);
  const taken = test.feedback.take(photo);
  assert.equal(taken.value, visible.value);
  assert.equal(taken.velocity, visible.velocity);
  release();
  assert.equal(test.frames.size, 0, 'Reopening keeps the spring in the lightbox.');
  assert.equal(photo.scale, 1);
  send(test.document, 'pointerup', photo);
  assert.equal(test.frames.size, 0, 'An old release cannot create a competing spring after take.');
}

{
  const test = setup(), first = element(), second = element();
  send(test.document, 'pointerdown', first);
  test.step();
  send(test.document, 'pointerdown', second);
  send(test.document, 'focusout', first);
  test.settle();
  assert.equal(first.scale, 1);
  assert.equal(second.scale, .97, 'Focus leaving the previous control cannot cancel the new press.');
  send(test.document, 'pointercancel', second);
  test.settle();
  assert.equal(second.scale, 1);
  send(test.document, 'keydown', first, { key: 'Enter' });
  test.settle();
  assert.equal(first.scale, .97);
  send(test.document, 'keyup', first, { key: 'Enter' });
  test.settle();
  assert.equal(first.scale, 1);
  send(test.document, 'pointerdown', first);
  test.step();
  test.window.dispatchEvent(new Event('pagehide'));
  assert.equal(first.scale, 1, 'History restoration starts with the normal scale.');
  assert.equal(test.frames.size, 0);
}

{
  const test = setup(true), button = element();
  send(test.document, 'pointerdown', button);
  assert.equal(test.frames.size, 0);
  assert.equal(button.scale, 1);
  test.motion.matches = false;
  send(test.document, 'pointerdown', button);
  test.step();
  test.motion.matches = true;
  test.motion.dispatchEvent(new Event('change'));
  assert.equal(button.scale, 1);
  assert.equal(test.frames.size, 0);
}
console.log('Press checks passed: spring press/release, interruption, scrolling, focus, keyboard, history, and reduced motion.');
