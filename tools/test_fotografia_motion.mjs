import assert from 'node:assert/strict';
import { advanceSpring, swipeTarget, parallaxGap, createWheelSwipe, createWheelDirection, createDismissGesture, developmentAt, closingTintAt, dismissalOpacity, sampleVelocity, shouldDismissPull, retargetReturn } from '../public/js/fotografia-motion.js';

const spring = (value, target, velocity = 0) => ({ value, target, velocity });
function simulate(state, frames, seconds = 1) {
  for (let i = 0; i < frames; i++) advanceSpring(state, seconds / frames);
  return state;
}

// Refresh rate must not change the route or settling point.
const sixty = simulate(spring(0, 1), 60, .4);
const oneTwenty = simulate(spring(0, 1), 120, .4);
assert.ok(Math.abs(sixty.value - oneTwenty.value) < 1e-10);
assert.ok(Math.abs(sixty.velocity - oneTwenty.velocity) < 1e-10);

// Reversing mid-flight retains the current position and momentum, then settles.
const interrupted = simulate(spring(0, 1), 12, .2);
const start = { ...interrupted };
interrupted.target = -1;
assert.equal(interrupted.value, start.value);
assert.equal(interrupted.velocity, start.velocity);
simulate(interrupted, 180, 3);
assert.equal(interrupted.value, -1);
assert.equal(interrupted.velocity, 0);

// Pointer distances, flings, reversal, and the ends of the photo collection.
assert.equal(swipeTarget(5.12, 0, 5, 94), 5);
assert.equal(swipeTarget(5.3, 0, 5, 94), 6);
assert.equal(swipeTarget(5.02, 2, 5, 94), 6);
assert.equal(swipeTarget(5.3, -2, 5, 94), 5);
assert.equal(swipeTarget(-.2, -5, 0, 94), 0);
assert.equal(swipeTarget(93.2, 5, 93, 94), 93);
assert.equal(swipeTarget(5.9, 40, 5, 94), 6);

// A whole wheel stroke owns one axis through its momentum, even when that
// tail is much more vertical than the fingers' original horizontal movement.
{
  const direction = createWheelDirection();
  assert.equal(direction.read(0, 200, true), null, 'Orphan momentum cannot invent a dismissal gesture.');
  assert.equal(direction.read(3, 2, false), null);
  assert.equal(direction.read(20, 4, false), 'x');
  assert.equal(direction.read(0, 200, false), 'x', 'A late physical tail keeps the chosen axis too.');
  assert.equal(direction.read(0, 200, true), 'x');
  assert.equal(direction.read(2, 40, false), 'y', 'Fresh fingers can choose down immediately after horizontal momentum.');
  assert.equal(direction.read(100, 50, false), 'y', 'An intentional vertical pull keeps its diagonal arc.');
  assert.equal(direction.read(200, 0, true), 'y');
  assert.equal(direction.read(-40, 2, false), 'x', 'Fresh fingers can immediately resume horizontal browsing.');
  direction.reset();
  assert.equal(direction.read(200, 200, true), null);

  // Without platform phase information, the existing quiet-boundary reset
  // ends the stroke. Direction still stays stable throughout the native tail.
  assert.equal(direction.read(2, 12), 'y');
  assert.equal(direction.read(40, 2), 'x');
  assert.equal(direction.read(0, 200), 'x');
  direction.reset();
  assert.equal(direction.read(0, 50), 'y');
}

// All 24 physical strokes recorded on a 1673px track are embedded below.
// Each explicit transition to momentum must advance in its direction,
// including the 87px/49ms and 100px/41ms swipes that native snapping rejected.
const recordedSwipes = [
  { at: 2792, release: 2918, samples: [[0, -1], [9, -6], [16, -9], [26, -10], [34, -12], [42, -17], [51, -24], [59, -43], [67, -15], [76, -23], [84, -45], [92, -7], [101, -38], [109, -8], [117, -26]] },
  { at: 3134, release: 3209, samples: [[0, -16], [9, -15], [17, -19], [25, -22], [34, -29], [41, -33], [51, -31], [58, -37], [66, -36], [75, -25]] },
  { at: 3433, release: 3516, samples: [[0, -9], [10, -11], [17, -26], [26, -20], [34, -33], [43, -32], [51, -31], [60, -13], [68, -58], [75, -36]] },
  { at: 3709, release: 3792, samples: [[0, -6], [8, -7], [17, -12], [24, -17], [33, -20], [41, -39], [50, -32], [58, -27], [67, -33], [75, -21]] },
  { at: 3976, release: 4059, samples: [[0, -2], [8, -7], [16, -11], [24, -13], [34, -17], [41, -24], [49, -41], [58, -32], [67, -45], [74, -17]] },
  { at: 4234, release: 4309, samples: [[0, 2], [8, 10], [17, 34], [26, 13], [34, 33], [42, 16], [50, 86], [59, 57], [66, 56]] },
  { at: 4468, release: 4509, samples: [[0, 17], [9, 20], [19, 54], [33, 9]] },
  { at: 4658, release: 4725, samples: [[0, 18], [10, 17], [17, 28], [26, 36], [34, 37], [43, 10], [59, 29]] },
  { at: 4860, release: 4933, samples: [[0, 17], [8, 39], [16, 40], [24, 51], [33, 54], [41, 63], [49, 52], [57, 27], [65, 43]] },
  { at: 5059, release: 5133, samples: [[0, 20], [9, 14], [16, 32], [24, 36], [34, 11], [42, 82], [50, 51], [58, 54], [67, 31]] },
  { at: 5250, release: 5316, samples: [[0, 11], [9, 12], [17, 21], [25, 30], [34, 34], [42, 51], [50, 64], [59, 65]] },
  { at: 5434, release: 5517, samples: [[0, 3], [8, 10], [17, 11], [25, 23], [34, 26], [41, 42], [51, 76], [59, 60], [67, 26], [75, 46]] },
  { at: 5642, release: 5717, samples: [[0, 12], [8, 11], [17, 26], [25, 40], [33, 63], [42, 79], [50, 55], [58, 49], [67, 62]] },
  { at: 5834, release: 5900, samples: [[0, 6], [8, 8], [16, 20], [25, 27], [33, 31], [41, 50], [50, 65], [58, 65]] },
  { at: 6033, release: 6100, samples: [[0, 12], [10, 10], [18, 22], [26, 9], [34, 28], [43, 80], [50, 16], [59, 66]] },
  { at: 6217, release: 6267, samples: [[0, 7], [8, 13], [17, 13], [25, 24], [33, 29], [42, 11]] },
  { at: 6401, release: 6450, samples: [[0, 3], [8, 9], [16, 17], [24, 20], [33, 14], [41, 24]] },
  { at: 6609, release: 6683, samples: [[0, 14], [8, 33], [16, 12], [25, 47], [33, 44], [42, 38], [49, 38], [58, 13], [66, 19]] },
  { at: 6809, release: 6875, samples: [[0, 11], [7, 40], [16, 18], [25, 32], [33, 46], [41, 61], [50, 42], [58, 43]] },
  { at: 7000, release: 7051, samples: [[0, 3], [9, 11], [17, 21], [25, 47], [34, 51], [41, 58]] },
  { at: 7201, release: 7276, samples: [[0, 5], [8, 18], [16, 8], [24, 37], [33, 39], [41, 48], [49, 42], [57, 32], [67, 9]] },
  { at: 7408, release: 7467, samples: [[0, 2], [9, 39], [18, 14], [26, 38], [34, 54], [43, 58], [51, 56]] },
  { at: 7609, release: 7667, samples: [[0, 7], [8, 21], [17, 8], [25, 36], [33, 36], [43, 63]] },
  { at: 7792, release: 7859, samples: [[0, 4], [9, 8], [17, 14], [25, 10], [33, 18], [42, 19], [50, 27], [59, 30]] },
];
const wheel = createWheelSwipe();
let actual = 24, intended = 24;
for (const recorded of recordedSwipes) {
  recorded.samples.forEach(function([elapsed, dx], index) {
    const result = wheel.read(dx, false, recorded.at + elapsed, actual, intended, 1673, 94);
    assert.equal(result.phase, 'drag');
    assert.equal(result.begin, index === 0);
    actual = result.value;
  });
  const direction = Math.sign(recorded.samples.reduce((sum, sample) => sum + sample[1], 0));
  const release = wheel.read(999, true, recorded.release, actual, intended, 1673, 94);
  assert.deepEqual(release, { phase: 'settle', target: intended + direction });
  intended = release.target;
  assert.equal(wheel.read(-999, true, recorded.release + 1, actual, intended, 1673, 94), null);
  assert.equal(wheel.finish(), null);
  // The preceding transition is deliberately still in flight at the next drag.
  actual += (intended - actual) * .35;
}
assert.equal(intended, 38);

// A fresh physical sample takes over the displayed position immediately,
// while its destination advances from the previous intended photograph.
wheel.reset();
assert.deepEqual(wheel.read(80, false, 0, 5, 5, 800, 94), { phase: 'drag', value: 5.1, begin: true });
assert.deepEqual(wheel.read(1, true, 16, 5.1, 5, 800, 94), { phase: 'settle', target: 6 });
assert.deepEqual(wheel.read(80, false, 17, 5.2, 6, 800, 94), { phase: 'drag', value: 5.3, begin: true });
assert.deepEqual(wheel.read(1, true, 18, 5.3, 6, 800, 94), { phase: 'settle', target: 7 });
const immediateReverse = wheel.read(-80, false, 19, 5.4, 7, 800, 94);
assert.equal(immediateReverse.phase, 'drag');
assert.equal(immediateReverse.begin, true);
assert.ok(Math.abs(immediateReverse.value - 5.3) < 1e-10);
assert.deepEqual(wheel.read(-1, true, 20, 5.3, 7, 800, 94), { phase: 'settle', target: 6 });

// Even an extreme physical impulse can select only one intended neighbor.
wheel.reset();
assert.equal(wheel.read(16000, false, 0, 5, 5, 800, 94).value, 6);
assert.deepEqual(wheel.read(16000, true, 1, 25, 5, 800, 94), { phase: 'settle', target: 6 });
assert.equal(wheel.read(16000, true, 2, 25, 6, 800, 94), null);

// A reversal within a physical stroke changes both travel and projection.
wheel.reset();
wheel.read(80, false, 0, 5, 5, 800, 94);
const reversed = wheel.read(-160, false, 16, 5.1, 5, 800, 94);
assert.ok(reversed.value < 5);
assert.equal(reversed.begin, false);
assert.deepEqual(wheel.read(-1, true, 17, reversed.value, 5, 800, 94), { phase: 'settle', target: 4 });
assert.equal(wheel.finish(), null);

// Bounds never accumulate hidden displacement, and a released edge swipe
// cannot block the very next physical event away from that edge.
for (const [edge, outward] of [[0, -1], [93, 1]]) {
  wheel.reset();
  assert.deepEqual(wheel.read(outward * 4000, false, 0, edge, edge, 800, 94), { phase: 'drag', value: edge, begin: true });
  assert.deepEqual(wheel.finish(), { phase: 'settle', target: edge });
  const inward = wheel.read(-outward * 80, false, 1, edge, edge, 800, 94);
  assert.ok((inward.value - edge) * outward < 0);
  assert.deepEqual(wheel.read(0, true, 2, inward.value, edge, 800, 94), { phase: 'settle', target: edge - outward });
}

// Time gaps never manufacture gesture boundaries. A no-inertia end is
// explicit, and an orphan inertia event cannot create or repeat a swipe.
wheel.reset();
assert.equal(wheel.read(80, true, 0, 5, 5, 800, 94), null);
assert.equal(wheel.read(80, undefined, 0, 5, 5, 800, 94), null);
assert.equal(wheel.finish(), null);
wheel.read(10, false, 1, 5, 5, 800, 94);
assert.equal(wheel.read(10, false, 1001, 5.0125, 5, 800, 94).begin, false);
assert.deepEqual(wheel.finish(), { phase: 'settle', target: 5 });
assert.equal(wheel.read(4000, true, 1002, 5.025, 5, 800, 94), null);
assert.equal(wheel.read(10, false, 1003, 5.025, 5, 800, 94).begin, true);
wheel.reset();
assert.equal(wheel.finish(), null);

// Finishing a stopped drag discards its old speed instead of reviving a fling;
// deliberate distance can still select the adjacent photo without inertia.
wheel.read(80, false, 0, 5, 5, 800, 94);
assert.deepEqual(wheel.finish(), { phase: 'settle', target: 5 });
wheel.read(240, false, 1, 5, 5, 800, 94);
assert.deepEqual(wheel.finish(), { phase: 'settle', target: 6 });

// Stronger mobile parallax preserves the requested visible gap.
for (const a of [100, 300, 900]) for (const b of [100, 500, 1000]) {
  const speed = .22;
  const gap = parallaxGap({ height: a, speed }, { height: b, speed }, 28);
  assert.ok(Math.abs(gap * (1 - speed) - speed * (a + b) / 2 - 28) < 1e-9);
}
// A small pull keeps the gallery covered; the reveal increases smoothly.
for (const height of [568, 844, 1100]) {
  assert.equal(dismissalOpacity(0, height), 1);
  assert.equal(dismissalOpacity(height * .08, height), 1);
  assert.ok(dismissalOpacity(height * .18, height) > .93);
  assert.equal(dismissalOpacity(height * .7, height), 0);
  let previous = 1;
  for (let pull = 0; pull <= height; pull++) {
    const opacity = dismissalOpacity(pull, height);
    assert.ok(opacity <= previous && opacity >= 0);
    previous = opacity;
  }
}

// Release carries the actual finger velocity into both position springs.
for (const opening of [.3, .75, 1]) for (const velocity of [-.5, 0, 2]) {
  const zoom = { value: opening, target: 1, velocity };
  const y = { value: 180, target: 240, velocity: 1600 };
  const x = { value: 40, target: 0, velocity: 600 };
  const start = { zoom: zoom.value, y: y.value, x: x.value };
  retargetReturn(zoom, y, x, 844);
  assert.equal(zoom.value, start.zoom, 'Retargeting does not reset the visible size.');
  assert.equal(y.value, start.y, 'Retargeting does not reset the visible position.');
  assert.equal(x.value, start.x);
  assert.equal(y.velocity, 1600, 'Release retains the full downward velocity.');
  assert.equal(x.velocity, 600, 'A diagonal flick retains its direction.');
  advanceSpring(x, .001, 16);
  advanceSpring(y, .001, 16);
  advanceSpring(zoom, .001, 16);
  assert.ok(x.value > start.x && y.value > start.y, 'The photo continues with the throw before turning toward its thumbnail.');
  for (let i = 0; i < 240; i++) {
    advanceSpring(zoom, 1 / 120, 16);
    advanceSpring(y, 1 / 120, 16);
    advanceSpring(x, 1 / 120, 16);
  }
  assert.equal(zoom.value, 0);
  assert.equal(y.value, 0);
  assert.equal(x.value, 0);
}

{
  const zoom = { value: 1, velocity: 0 }, y = { value: 180, velocity: 0 }, x = { value: 20, velocity: 0 };
  retargetReturn(zoom, y, x, 844);
  assert.equal(y.velocity, 0, 'A held release does not receive an invented flick.');
  x.velocity = 6000; y.velocity = 8000;
  retargetReturn(zoom, y, x, 844);
  assert.ok(Math.abs(Math.hypot(x.velocity, y.velocity) - 844 * 4) < 1e-9);
  assert.equal(x.velocity / y.velocity, .75, 'Extreme samples are bounded without changing the throw direction.');
}

// Velocity is consistent across sparse, dense, and irregular browser samples.
for (const times of [[60], [20, 40, 60], [8, 16, 24, 32, 40, 48, 56, 60], [7, 31, 45, 60]]) {
  const samples = [{ x: 0, y: 0, time: 0 }];
  for (const time of times) sampleVelocity(samples, time * .3, time * .6, time);
  const velocity = sampleVelocity(samples, 18, 36, 68);
  assert.ok(Math.abs(velocity.y - 36 / .068) < 1e-9);
  assert.ok(Math.abs(velocity.x - 18 / .068) < 1e-9);
  for (const height of [667, 844, 1194]) assert.equal(shouldDismissPull(36, velocity.y, height), true);
  assert.equal(sampleVelocity(samples, 18, 36, 180).y, 0, 'Holding still removes the old throw.');
}
{
  const samples = [{ x: 0, y: 0, time: 0 }];
  sampleVelocity(samples, 0, 100, 100);
  const reversed = sampleVelocity(samples, 0, 85, 120);
  assert.ok(reversed.y < 0);
  assert.equal(shouldDismissPull(85, reversed.y, 844), false, 'A reversal is respected immediately.');
}

// An observed stationary prelude cannot dilute a fresh quick flick. Sparse,
// dense and irregular samples describe the same hold followed by linear motion.
for (const times of [[60, 76], [20, 40, 60, 64, 68, 72, 76], [7, 31, 60, 67, 76]]) {
  const samples = [{ x: 0, y: 0, time: 0 }];
  let moving;
  for (const time of times) {
    const distance = Math.max(0, time - 60) * 2.5;
    moving = sampleVelocity(samples, distance * .5, distance, time);
  }
  assert.equal(moving.y, 2500, 'Velocity starts at the last observed still point.');
  assert.equal(moving.x, 1250, 'A diagonal flick preserves its measured direction.');
  const released = sampleVelocity(samples, 20, 40, 84);
  assert.ok(Math.abs(released.y - 40 / .024) < 1e-9,
    'The eight milliseconds of stationary release appropriately reduce the measured speed.');
  assert.equal(released.x / released.y, .5);
  const paused = sampleVelocity(samples, 20, 40, 124);
  assert.ok(paused.y < released.y && paused.y > 0, 'A real post-flick pause still slows release.');
  assert.equal(sampleVelocity(samples, 20, 40, 164).y, 0, 'A held release does not resurrect old momentum.');
}
// Small real touch jitter counts as an observed hold, but continuous slow
// movement cannot be trimmed repeatedly merely because each event is small.
for (const jitter of [1, 2]) {
  const samples = [{ x: 0, y: 0, time: 0 }];
  sampleVelocity(samples, 0, jitter, 60);
  sampleVelocity(samples, 0, 40, 76);
  const released = sampleVelocity(samples, 0, 40, 84);
  assert.ok(Math.abs(released.y - (40 - jitter) / .024) < 1e-9,
    'Only movement after the final observed quiet point contributes to the fresh flick.');
}
{
  const samples = [{ x: 0, y: 0, time: 0 }];
  for (let time = 16; time <= 320; time += 16) {
    const velocity = sampleVelocity(samples, 0, time / 16, time);
    assert.ok(Math.abs(velocity.y - 62.5) < 1e-9,
      'A continuous one-pixel-per-event drag retains its measured speed.');
    if (time >= 96) assert.ok(samples.length >= 5,
      'A slow drag keeps its full measurement history instead of repeatedly restarting.');
  }
}

// Do not invent a quiet prelude from one tiny movement sample or from missing
// events: the restart requires an observed stationary cluster lasting 20 ms.
for (const jitter of [0, 1]) {
  const samples = [{ x: 0, y: 0, time: 0 }];
  sampleVelocity(samples, 0, jitter, 10);
  sampleVelocity(samples, 0, 40, 26);
  assert.ok(Math.abs(sampleVelocity(samples, 0, 40, 34).y - 40 / .034) < 1e-9);
}
{
  const samples = [{ x: 0, y: 0, time: 0 }];
  assert.ok(Math.abs(sampleVelocity(samples, 0, 40, 76).y - 40 / .076) < 1e-9,
    'Missing intermediate samples cannot prove a faster unobserved flick.');
}

// Restarting after a recorded mid-gesture hold discards the old stroke, without
// losing reversal handling or injecting velocity into stationary events.
{
  const samples = [{ x: 0, y: 0, time: 0 }];
  sampleVelocity(samples, 0, 60, 20);
  sampleVelocity(samples, 0, 60, 40);
  sampleVelocity(samples, 0, 60, 60);
  const restarted = sampleVelocity(samples, 0, 100, 76);
  assert.equal(restarted.y, 2500);
  const reversed = sampleVelocity(samples, 0, 80, 92);
  assert.equal(reversed.y, -1250, 'The next upward reversal takes over immediately.');
}
{
  const samples = [{ x: 0, y: 0, time: 0 }];
  sampleVelocity(samples, 0, 0, 60);
  assert.equal(sampleVelocity(samples, 0, 40, 200).y, 0,
    'An unsampled long gap cannot be treated as an invented quick flick.');
  assert.equal(sampleVelocity(samples, 0, 40, 220).y, 0);
}

// Small vertical deltas accumulate before fixing the pull direction.
const dismiss = createDismissGesture();
assert.equal(dismiss.idle, 180);
assert.equal(dismiss.pull, 0);
assert.equal(dismiss.locked, false);
assert.equal(dismiss.reversing, false);
assert.equal(dismiss.read(2, 0), null);
assert.equal(dismiss.read(8, 16), null);
assert.equal(dismiss.pull, 0);
assert.equal(dismiss.read(2, 32), null);
assert.equal(dismiss.pull, 12);

// Reversing reduces the pull immediately; it does not change its initial
// direction or turn travel past the origin into an opposite dismissal.
assert.equal(dismiss.read(28, 48), null);
assert.equal(dismiss.read(-15, 64), null);
assert.equal(dismiss.pull, 25);
assert.equal(dismiss.reversing, true);
assert.equal(dismiss.read(-200, 80), null);
assert.equal(dismiss.pull, 0);
assert.equal(dismiss.locked, false);

// Either initial direction can dismiss, exactly once at the requested distance.
for (const direction of [-1, 1]) {
  dismiss.reset();
  assert.equal(dismiss.read(direction * 40, 1000), null);
  assert.equal(dismiss.pull, 40);
  assert.equal(dismiss.read(direction * 80, 1016), null);
  assert.equal(dismiss.read(direction * 8, 1032), 'dismiss');
  assert.equal(dismiss.pull, 128);
  assert.equal(dismiss.locked, true);
  assert.equal(dismiss.read(direction * 50, 1048), null);
  assert.equal(dismiss.pull, 128);
}
dismiss.reset();
assert.equal(dismiss.read(100, 1100, 110), null);
assert.equal(dismiss.read(10, 1116, 110), 'dismiss');

// A locked dismissal consumes its entire tail, including strong new peaks.
// Reversal remains observable so the caller can interrupt its closing spring.
dismiss.reset();
assert.equal(dismiss.read(140, 1200), 'dismiss');
assert.equal(dismiss.read(-6, 1216), null);
assert.equal(dismiss.reversing, false);
assert.equal(dismiss.read(-30, 1232), null);
assert.equal(dismiss.reversing, true);
assert.equal(dismiss.locked, true);
for (const [time, delta] of [[1248, 32], [1264, 200], [1280, 6], [1296, -80]]) {
  assert.equal(dismiss.read(delta, time), null);
  assert.equal(dismiss.locked, true);
  assert.equal(dismiss.pull, 140);
}
assert.equal(dismiss.read(20, 1296 + dismiss.idle - 1), null);
assert.equal(dismiss.locked, true);
assert.equal(dismiss.read(-50, 1296 + dismiss.idle * 2 - 1), null);
assert.equal(dismiss.locked, false);
assert.equal(dismiss.reversing, false);
assert.equal(dismiss.pull, 50);

// Explicitly locking a partial pull also consumes its tail. Reset releases it
// immediately, and a zero delta does not extend the quiet boundary.
dismiss.reset();
assert.equal(dismiss.read(25, 2000), null);
dismiss.lock();
assert.equal(dismiss.read(200, 2016), null);
assert.equal(dismiss.locked, true);
assert.equal(dismiss.pull, 25);
assert.equal(dismiss.read(0, 2100), null);
assert.equal(dismiss.read(-30, 2016 + dismiss.idle), null);
assert.equal(dismiss.locked, false);
assert.equal(dismiss.pull, 30);
dismiss.reset();
assert.equal(dismiss.pull, 0);
assert.equal(dismiss.locked, false);
assert.equal(dismiss.reversing, false);
assert.equal(dismiss.read(128, 2200), 'dismiss');

// Backdrop closure uses a spring too: retargeting preserves the displayed value
// and velocity, then returns smoothly to an opaque background.
const backdropSpring = spring(1, 0);
for (let frame = 0; frame < 20; frame++) advanceSpring(backdropSpring, .016, 8);
assert.ok(backdropSpring.value > 0 && backdropSpring.value < 1);
const closingValue = backdropSpring.value;
const closingVelocity = backdropSpring.velocity;
backdropSpring.target = 1;
assert.equal(backdropSpring.value, closingValue);
assert.equal(backdropSpring.velocity, closingVelocity);
for (let frame = 0; frame < 120; frame++) advanceSpring(backdropSpring, .016, 22);
assert.equal(backdropSpring.value, 1);
assert.equal(backdropSpring.velocity, 0);

// Dismissing during any development phase clears red over 220 ms without
// increasing it, whether exposure is frozen or continues toward full color.
for (const initial of [.02, .1, .3, .5, .8]) {
  for (const continuing of [false, true]) {
    let previous = developmentAt(initial).tint;
    for (let milliseconds = 0; milliseconds <= 240; milliseconds += 10) {
      const progress = continuing ? initial + (1 - initial) * Math.min(1, milliseconds / 300) : initial;
      const tint = developmentAt(progress).tint * closingTintAt(initial, progress, milliseconds);
      assert.ok(tint <= previous + 1e-10);
      previous = tint;
    }
    assert.equal(previous, 0);
  }
}

// Begin on plain background. Shadows emerge before highlights; optional tint
// belongs only to the developing image and disappears before the final frame.
const alpha = (state, luminance) => Math.max(0, Math.min(1, 3 * (1 - luminance) + state.intercept));
assert.equal(developmentAt(0).opacity, 0);
assert.equal(alpha(developmentAt(0), 0), 0);
assert.equal(developmentAt(0).tint, 0);
assert.ok(developmentAt(.2).opacity > 0);
assert.ok(developmentAt(.3).tint > .5);
const developing = developmentAt(.5);
assert.ok(alpha(developing, .2) > .5);
assert.equal(alpha(developing, .9), 0);
assert.equal(alpha(developmentAt(1), 1), 1);
assert.equal(developmentAt(1).opacity, 1);
assert.equal(developmentAt(1).tint, 0);
assert.equal(developmentAt(1).saturation, 1);
console.log('Motion checks passed: springs, pointer targets, recorded wheel swipes, vertical dismissal, interruption, quiet boundaries, development, and spacing.');

// The mobile photo gets one small rebound at all refresh rates; existing
// callers retain critically damped motion. Retargeting keeps live velocity.
for (const fps of [30, 60, 120]) {
  for (const target of [0, 1]) {
    const photo = { value: 1 - target, target, velocity: 0 };
    let overshoot = 0;
    for (let frame = 0; frame < fps * 2; frame++) {
      advanceSpring(photo, 1 / fps, target ? 18 : 13, .78);
      overshoot = Math.max(overshoot, target ? photo.value - 1 : -photo.value);
    }
    assert.ok(overshoot > .015 && overshoot < .025, 'A restrained 2% rebound, without extra oscillation.');
    assert.equal(photo.value, target);
    assert.equal(photo.velocity, 0);
  }
  const photo = { value: .5, target: 1, velocity: 2 };
  photo.target = 0;
  advanceSpring(photo, .00001, 13, .78);
  assert.ok(Math.abs(photo.value - .5) < .0001, 'Retargeting never jumps the photo.');
  assert.ok(photo.velocity > 1.99, 'Retargeting preserves momentum.');
}
