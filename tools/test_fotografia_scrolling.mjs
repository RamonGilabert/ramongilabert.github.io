import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { followingTop, parallaxRange, mobileSpeeds } from '../public/js/fotografia-layout.js';

const source = await fs.readFile(new URL('../public/js/fotografia.js', import.meta.url), 'utf8');
const functions = ['layout', 'paint', 'requestFrame', 'scrollFrame', 'driftAt', 'draw'].map(name => {
  const body = source.match(new RegExp('  function ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}'))?.[0];
  assert.ok(body, name);
  return body;
}).join('\n');
const resize = source.match(/  window.addEventListener\('resize', function\(\) \{[\s\S]*?\n  \}, \{ passive: true \}\);/)?.[0];
assert.ok(resize);

function fixture(width, touch, timelines = true) {
  const frames = new Map();
  const node = () => ({ style: { setProperty(name, value) { this[name] = value; } },
    classList: { toggle() {} } });
  const context = {
    window: { innerWidth: width, innerHeight: 1194, scrollY: 0,
      addEventListener(name, callback) { context[name] = callback; } },
    document: { body: node() },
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
    requestAnimationFrame(callback) { frames.set(1, callback); return 1; }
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
for (const width of [390, 744, 834, 1024, 1194, 1366]) {
  const gallery = fixture(width, true);
  assert.ok(gallery.photographs.every(photo => photo.nativeParallax));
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
  assert.equal(older.frames.size, 0, 'The fallback has no idle animation loop.');
  assert.notEqual(older.photographs[0].element.style.transform, originalTransforms[0]);
  assert.notEqual(older.photographs[1].element.style.transform, originalTransforms[1]);
  for (let index = 0; index < 2; index++) {
    assert.ok(Math.abs(older.photographs[index].drift - initial[index] - 100 * older.photographs[index].speed) < 1e-8,
      'Nearby prints keep their exact relative speeds on older touch browsers.');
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

// Modern desktop browsers use the same parallax geometry; their remaining
// scroll callback only tracks the location rail. Older desktops retain motion.
const desktop = fixture(1280, false);
assert.ok(desktop.photographs.every(photo => photo.nativeParallax));
const transforms = desktop.photographs.map(photo => photo.element.style.transform);
desktop.window.scrollY = 250;
desktop.scrollFrame(); desktop.flush();
assert.deepEqual(desktop.photographs.map(photo => photo.element.style.transform), transforms);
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
console.log('Scrolling checks passed: tablet widths, native motion, touch fallback with distinct speeds, toolbar stability, real resize, desktop fallback, and reduced motion.');
