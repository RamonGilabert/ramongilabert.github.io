import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { followingTop, parallaxRange, mobileSpeeds } from '../public/js/fotografia-layout.js';

const source = await fs.readFile(new URL('../public/js/fotografia.js', import.meta.url), 'utf8');
const functions = ['layout', 'paintIntroduction', 'paint', 'requestFrame', 'scrollFrame', 'driftAt', 'scrollFor', 'draw', 'measurePhoto'].map(name => {
  const body = source.match(new RegExp('  function ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}'))?.[0];
  assert.ok(body, name);
  return body;
}).join('\n');
const resize = source.match(/  window.addEventListener\('resize', function\(\) \{[\s\S]*?\n  \}, \{ passive: true \}\);/)?.[0];
assert.ok(resize);

function fixture(width, touch, timelines = true) {
  const frames = new Map();
  const node = () => ({ style: { setProperty(name, value) { this[name] = value; } },
    classList: { toggle(name, active) { this[name] = active; } } });
  const context = {
    window: { innerWidth: width, innerHeight: 1194, scrollY: 0,
      addEventListener(name, callback) { context[name] = callback; } },
    document: { body: node() },
    introduction: { ...node(), offsetTop: 72, offsetHeight: 146 },
    introductionSpeed: 0, introductionEnd: 0, introductionDrift: 0,
    touchInput: { matches: touch }, reducedMotion: { matches: false }, scrollTimeline: timelines,
    room: { clientWidth: width - 80, getBoundingClientRect: () => ({ left: 40, top: 300 }), style: {} },
    guides: node(), grid: false, legend: 3, mobileLayout: 0, roomTop: 0, roomWidth: 0, viewport: 1194,
    mobileLayouts: [{ divisions: 13, gap: 12, space: 40, spans: [11, 9], columns: [0, 4], captions: true }],
    columns: [0, 6, 3, 8, 1, 6], columnSpeeds: [.16, .32, .06, .24], mobileSpeeds,
    photographs: Array.from({ length: 6 }, (_, index) => ({
      ratio: index % 2 ? 1.5 : .66, random: .3, element: node(),
      image: {}, caption: { offsetHeight: 40 }
    })),
    places: [], activePlace: -1, frame: 0,
    clamp: (value, min, max) => Math.max(min, Math.min(max, value)), followingTop, parallaxRange,
    wrapIntroduction() { context.layouts = (context.layouts || 0) + 1; },
    stopAnimations() { context.cancellations = (context.cancellations || 0) + 1; },
    requestAnimationFrame(callback) { frames.set(1, callback); return 1; },
    cancelAnimationFrame(id) { frames.delete(id); }
  };
  vm.createContext(context);
  vm.runInContext(functions + '\n' + resize, context);
  context.flush = () => { const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback()); };
  context.frames = frames;
  context.layout(); context.flush();
  return context;
}

// Tablets keep the wider composition but use browser-owned motion, even with a
// trackpad attached. Scrolling cannot mutate or recreate the visible prints.
for (const width of [320, 390, 744, 834, 1024, 1194, 1366]) {
  const gallery = fixture(width, true);
  assert.ok(gallery.photographs.every(photo => photo.nativeParallax));
  assert.ok(gallery.photographs.every(photo => photo.upward));
  assert.equal(gallery.introduction.classList['scroll-parallax'], true,
    'The whole mobile intro uses the same native scroll timeline as the photographs.');
  const introStyle = gallery.introduction.style;
  const introSpeed = -parseFloat(introStyle['--photo-to']) / parseFloat(introStyle['--scroll-end']);
  assert.ok(introSpeed > gallery.photographs[0].speed && introSpeed - gallery.photographs[0].speed < .06,
    'The intro drifts a little faster than the first photo.');
  const transforms = gallery.photographs.map(photo => photo.element.style.transform);
  gallery.window.scrollY = 350;
  gallery.scrollFrame();
  assert.equal(gallery.frames.size, 0, 'Touch scrolling does not schedule a gallery JS frame.');
  assert.deepEqual(gallery.photographs.map(photo => photo.element.style.transform), transforms);
  const geometry = gallery.photographs.map(photo => [photo.y, photo.range, photo.width]);
  gallery.window.innerHeight -= 100;
  gallery.resize();
  assert.equal(gallery.layouts, 1, 'Browser-bar height changes do not rebuild the gallery.');
  assert.equal(gallery.cancellations, undefined, 'A toolbar resize cannot abruptly finish the entrance.');
  assert.deepEqual(gallery.photographs.map(photo => [photo.y, photo.range, photo.width]), geometry);

  // A real width/orientation layout still updates dimensions and ranges.
  gallery.room.clientWidth += 180;
  gallery.window.innerWidth += 180;
  gallery.layout();
  assert.notEqual(gallery.photographs[0].width, geometry[0][2]);
  assert.equal(gallery.viewport, gallery.window.innerHeight);

  const older = fixture(width, true, false);
  assert.ok(older.photographs.every(photo => photo.speed > 0 && !photo.nativeParallax));
  assert.deepEqual(older.photographs.map(photo => photo.speed), fixture(width, true).photographs.map(photo => photo.speed),
    'Unsupported scroll timelines must not remove or weaken the parallax.');
  const initial = older.photographs.map(photo => photo.drift);
  const originalTransforms = older.photographs.map(photo => photo.element.style.transform);
  older.room.getBoundingClientRect = () => { throw new Error('Scrolling must not measure layout.'); };
  older.window.scrollY = 100;
  older.scrollFrame(); older.scrollFrame(); older.scrollFrame();
  assert.equal(older.frames.size, 1, 'A scroll burst shares one animation frame.');
  older.flush();
  assert.ok(Math.abs(older.introductionDrift + 100 * introSpeed) < 1e-8,
    'The fallback preserves the native intro speed.');
  assert.equal(older.frames.size, 0, 'The fallback has no idle animation loop.');
  assert.notEqual(older.photographs[0].element.style.transform, originalTransforms[0]);
  assert.notEqual(older.photographs[1].element.style.transform, originalTransforms[1]);
  for (let index = 0; index < 2; index++) {
    assert.ok(Math.abs(older.photographs[index].drift - initial[index] + 100 * older.photographs[index].speed) < 1e-8,
      'Nearby prints drift upward at their exact relative speeds on older touch browsers.');
  }
  const settledTransforms = older.photographs.map(photo => photo.element.style.transform);
  older.window.innerHeight -= 100;
  older.resize();
  assert.equal(older.layouts, 1);
  assert.equal(older.cancellations, undefined);
  assert.deepEqual(older.photographs.map(photo => photo.element.style.transform), settledTransforms,
    'Toolbar movement does not interrupt the fallback or reset its image transforms.');
  older.reducedMotion.matches = true;
  older.scrollFrame();
  assert.equal(older.frames.size, 0, 'Reduced motion still skips touch parallax.');
}

// A tap can run before either scroll-driven implementation paints its latest
// frame. Measurement must catch up without moving the page or changing layout.
for (const timelines of [true, false]) {
  const gallery = fixture(390, true, timelines);
  const photo = gallery.photographs[1];
  photo.image.getBoundingClientRect = () => {
    const top = gallery.roomTop + photo.y + photo.drift - gallery.window.scrollY;
    return { top, bottom: top + photo.height, left: 40 + photo.x, right: 40 + photo.x + photo.width,
      width: photo.width, height: photo.height };
  };
  gallery.window.scrollTo = () => { throw new Error('Measuring a photograph cannot scroll the gallery.'); };
  gallery.room.getBoundingClientRect = () => { throw new Error('Measurement must reuse the existing gallery layout.'); };
  const oldTransform = photo.element.style.transform;
  gallery.window.scrollY = 350;
  gallery.scrollFrame();
  const stale = photo.image.getBoundingClientRect();
  assert.equal(gallery.frames.size, timelines ? 0 : 1);
  const expectedTop = gallery.roomTop + photo.y + gallery.driftAt(photo, 350) - 350;
  const measured = gallery.measurePhoto(1);
  assert.equal(measured.top, expectedTop, 'Opening geometry follows the latest scroll before the pending render step.');
  assert.notEqual(measured.top, stale.top);
  assert.equal(measured.bottom, expectedTop + photo.height);
  assert.equal(measured.left, stale.left);
  assert.equal(measured.width, stale.width);
  assert.equal(measured.height, stale.height);
  assert.equal(gallery.frames.size, 0, 'Measurement consumes a pending JS draw without adding an animation frame.');
  assert.equal(gallery.window.scrollY, 350);
  if (timelines) assert.equal(photo.element.style.transform, oldTransform, 'Native parallax stays owned by its scroll timeline.');
  else {
    assert.notEqual(photo.element.style.transform, oldTransform, 'The pending fallback paint completes before the rectangle is read.');
    assert.equal(photo.drift, gallery.driftAt(photo, 350));
  }
}

// Measure the actual gallery functions and the CSS endpoints they produce.
// No print may drift downward, reverse at the viewport centre, or acquire a
// delayed catch-up movement when the finger changes scrolling direction.
for (const height of [568, 844, 1194]) {
  const gallery = fixture(390, true);
  gallery.window.innerHeight = height;
  gallery.layout(); gallery.flush();
  const speeds = new Set();
  for (const photo of gallery.photographs) {
    const style = photo.element.style;
    const start = parseFloat(style['--scroll-start']), end = parseFloat(style['--scroll-end']);
    const from = parseFloat(style['--photo-from']), to = parseFloat(style['--photo-to']);
    assert.equal(from, photo.y, 'Upward drift begins at the original layout position.');
    assert.ok(to < from, 'Every mobile timeline points upward.');
    assert.equal(start, Math.max(0, gallery.roomTop + photo.y - height - 200));
    assert.ok(gallery.driftAt(photo, 0) === 0, 'The initial composition stays in its original position.');
    assert.ok(gallery.roomTop + to - end + photo.height <= -200 + 1e-8,
      'The final clamp stays at least 200px beyond the viewport.');
    let previous = Infinity;
    for (let scroll = Math.max(0, start - 50); scroll <= end + 50; scroll += 13) {
      const drift = gallery.driftAt(photo, scroll);
      assert.ok(drift <= 0 && drift <= previous, 'Forward scrolling never sends a print downward.');
      previous = drift;
      const progress = Math.max(0, Math.min(1, (scroll - start) / (end - start)));
      assert.ok(Math.abs(from + (to - from) * progress - photo.y - drift) < 1e-8,
        'Native CSS and JS fallback positions match, including offscreen clamps.');
    }
    for (const fraction of [.2, .5, .8]) {
      const scroll = gallery.scrollFor(photo, height * fraction);
      if (scroll < 10) continue; // The first print cannot scroll below its initial position.
      const centre = gallery.roomTop + photo.y + gallery.driftAt(photo, scroll) - scroll + photo.height / 2;
      assert.ok(Math.abs(centre - height * fraction) < 1e-8,
        'Photo navigation and lightbox return use the same motion geometry.');
      const drift = gallery.driftAt(photo, scroll);
      assert.ok(Math.abs(gallery.driftAt(photo, scroll + 10) - drift + 10 * photo.speed) < 1e-8);
      assert.ok(Math.abs(gallery.driftAt(photo, scroll - 10) - drift - 10 * photo.speed) < 1e-8);
    }
    speeds.add(photo.speed);
  }
  assert.equal(speeds.size, mobileSpeeds.length, 'Neighbouring prints retain their different speeds.');
  gallery.grid = true;
  gallery.layout();
  assert.ok(gallery.photographs.every(photo => photo.speed === 0 && !photo.nativeParallax));
  gallery.grid = false;
  gallery.reducedMotion.matches = true;
  gallery.layout();
  assert.ok(gallery.photographs.every(photo => photo.speed === 0 && !photo.nativeParallax));
  assert.equal(gallery.introduction.classList['scroll-parallax'], false);
  assert.equal(gallery.introductionDrift, 0, 'Reduced motion restores the intro to its natural position.');
}

// Modern desktop browsers use the same parallax geometry; their remaining
// scroll callback only tracks the location rail. Older desktops retain motion.
const desktop = fixture(1280, false);
assert.equal(desktop.introduction.classList['scroll-parallax'], false, 'Desktop text retains natural scrolling.');
assert.ok(desktop.photographs.every(photo => photo.nativeParallax));
assert.ok(desktop.photographs.every(photo => !photo.upward));
for (const photo of desktop.photographs) for (const scroll of [0, 350, 800, 1500, 3000]) {
  const distance = scroll + desktop.viewport / 2 - desktop.roomTop - photo.y - photo.height / 2;
  const original = Math.max(-photo.range, Math.min(photo.range, distance * photo.speed));
  assert.equal(desktop.driftAt(photo, scroll), original, 'Desktop keeps its existing motion.');
}
const transforms = desktop.photographs.map(photo => photo.element.style.transform);
desktop.window.scrollY = 250;
desktop.scrollFrame(); desktop.flush();
assert.deepEqual(desktop.photographs.map(photo => photo.element.style.transform), transforms);
// A native-timeline frame only needs the head photograph of each location.
const markers = [0, 2, 4];
desktop.places = markers.map(index => ({ index, button: { setAttribute() {}, removeAttribute() {} } }));
let sampled = [];
const driftAt = desktop.driftAt;
desktop.driftAt = (photo, scroll) => {
  sampled.push(desktop.photographs.indexOf(photo));
  return driftAt(photo, scroll);
};
for (const scroll of [0, 1000, 2000, 4000, 200]) {
  const expected = markers.reduce((current, photoIndex, placeIndex) => {
    const photo = desktop.photographs[photoIndex];
    return desktop.roomTop + photo.y + driftAt(photo, scroll) <= scroll + desktop.viewport / 2 ? placeIndex : current;
  }, 0);
  sampled = [];
  desktop.window.scrollY = scroll;
  desktop.scrollFrame(); desktop.flush();
  assert.deepEqual(sampled, markers, 'Native parallax skips every photograph outside the location index.');
  assert.equal(desktop.activePlace, expected, 'The location rail follows the same photograph in both directions.');
}
desktop.window.innerHeight = 900;
desktop.resize();
assert.equal(desktop.layouts, 2, 'Desktop window resizing still updates the layout.');
const legacy = fixture(1280, false, false);
const original = legacy.photographs[0].element.style.transform;
legacy.window.scrollY = 250;
legacy.scrollFrame(); legacy.flush();
assert.notEqual(legacy.photographs[0].element.style.transform, original);

desktop.reducedMotion.matches = true;
desktop.layout();
assert.ok(desktop.photographs.every(photo => photo.speed === 0 && !photo.nativeParallax));
console.log('Scrolling checks passed: upward mobile drift, varied speeds, matching native/fallback motion, navigation geometry, toolbar stability, desktop motion, and reduced motion.');
