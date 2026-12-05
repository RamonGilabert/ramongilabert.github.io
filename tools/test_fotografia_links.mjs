import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { connectPhotoLinks } from '../public/js/fotografia-links.js';

const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
const source = await fs.readFile(new URL('../public/js/fotografia.js', import.meta.url), 'utf8');
const ensureSource = source.match(/  function ensurePhotoVisible\([^)]*\) \{[\s\S]*?\n  \}/)?.[0];
const measureSource = source.match(/  function measurePhoto\(index\) \{[\s\S]*?\n  \}/)?.[0];
assert.ok(ensureSource, 'Gallery provides the detail return callback.');
assert.ok(measureSource, 'Opening and returning share a current-scroll measurement.');
assert.match(source, /createDetail\(photographs, reducedMotion, interruptMotion, ensurePhotoVisible, measurePhoto\)/);
const interrupt = source.match(/  function interruptMotion\(\) \{[\s\S]*?\n  \}/)[0];
vm.runInNewContext(interrupt + '\ninterruptMotion();', {
  rearranging: false,
  stopAnimations() { assert.fail('A normal tap must not finish the development of every thumbnail.'); }
});

// Exercise the actual callback with a real parallax coordinate calculation.
for (const speed of [0, .06, .16, .22, .32]) {
  const viewport = 800, roomTop = 400;
  const photo = { y: 4800, height: 500, speed };
  const scrolls = [];
  let draws = 0, paintedScroll = 0;
  const window = { scrollY: 0, scrollTo({ top, behavior }) {
    assert.equal(behavior, 'instant'); this.scrollY = top; scrolls.push(top);
  } };
  const rect = () => {
    const top = roomTop + photo.y + (paintedScroll + viewport / 2 - roomTop - photo.y - photo.height / 2) * speed - paintedScroll;
    return { top, bottom: top + photo.height, height: photo.height };
  };
  photo.image = { getBoundingClientRect: rect };
  const context = { photographs: [photo], viewport, window, frame: 3, scrollTimeline: false,
    scrollFor: (p, screenCenter) => roomTop + p.y + p.height / 2 - (screenCenter - viewport / 2 * p.speed) / (1 - p.speed),
    cancelAnimationFrame() {}, draw() { context.frame = 0; draws++; paintedScroll = window.scrollY; } };
  vm.createContext(context);
  vm.runInContext(measureSource + '\n' + ensureSource + '\nthis.ensure = ensurePhotoVisible;', context);
  const returned = context.ensure(0);
  assert.equal(scrolls.length, 1);
  assert.equal(draws, 2, 'Flush pending geometry before measuring, then paint the repositioned destination.');
  assert.ok(returned.top >= 0 && returned.bottom <= viewport);
  context.ensure(0);
  assert.equal(scrolls.length, 1, 'Visible photos do not change scroll.');
  photo.image.getBoundingClientRect = () => ({ top: -490, bottom: 10, height: 500 });
  context.ensure(0);
  assert.equal(scrolls.length, 1, 'Partly visible photos also retain scroll.');
  context.ensure(0, true);
  assert.equal(scrolls.length, 2, 'A newly browsed photo gets a full visible destination, even if a sliver was on screen.');
}

// A compositor-driven transform can still report its pre-scroll position in
// the same task. Closing must target the new thumbnail position immediately.
{
  const roomTop = 350, viewport = 844;
  const photo = { y: 2400, height: 260, width: 300, speed: .22, range: 300, nativeParallax: true };
  const stale = { top: 2450, bottom: 2650, left: 24, right: 324, width: 300, height: 200 };
  photo.image = { getBoundingClientRect: () => stale };
  const window = { scrollY: 0, scrollTo({ top }) { this.scrollY = top; } };
  const context = { photographs: [photo], viewport, roomTop, window, frame: 0, scrollTimeline: true,
    scrollFor: (p, center) => roomTop + p.y + p.height / 2 - (center - viewport / 2 * p.speed) / (1 - p.speed),
    driftAt: (p, scroll) => Math.max(-p.range, Math.min(p.range, (scroll + viewport / 2 - roomTop - p.y - p.height / 2) * p.speed)),
    cancelAnimationFrame() {}, draw() {} };
  vm.createContext(context);
  vm.runInContext(measureSource + '\n' + ensureSource + '\nthis.ensure = ensurePhotoVisible;', context);
  const destination = context.ensure(0);
  assert.equal(destination.top, (viewport - photo.height) / 2);
  assert.equal(destination.bottom, destination.top + stale.height);
  assert.equal(destination.left, 24);
  assert.equal(destination.width, 300);
  assert.notEqual(destination.top, stale.top);
}

// A native scroll timeline can report a visible old DOM rect after carousel
// browsing has already moved the document. Never let it veto repositioning.
{
  const functions = ['driftAt', 'scrollFor'].map(name =>
    source.match(new RegExp('  function ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}'))[0]).join('\n');
  const scrolls = [];
  const photo = { y: 2400, height: 260, width: 300, speed: .14, range: 220,
    upward: true, nativeParallax: true };
  let box = { top: 300, bottom: 520, left: 24, right: 324, width: 300, height: 220 };
  photo.image = { getBoundingClientRect: () => box };
  const context = { photographs: [photo], roomTop: 350, viewport: 844, frame: 0, scrollTimeline: true,
    window: { scrollY: 0, innerHeight: 844, visualViewport: { height: 724 },
      scrollTo({ top }) { this.scrollY = top; scrolls.push(top); } },
    clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
    cancelAnimationFrame() {}, draw() {} };
  vm.createContext(context);
  vm.runInContext(functions + '\n' + measureSource + '\n' + ensureSource, context);
  let returned = context.ensurePhotoVisible(0);
  assert.equal(scrolls.length, 1, 'An obsolete visible rect cannot strand the selected thumbnail offscreen.');
  assert.ok(returned.top > 0 && returned.bottom < 724, 'Use the visible height below the expanded Safari toolbar.');
  assert.equal(returned.top + photo.height / 2, 724 / 2);
  // The reverse stale snapshot must not move a destination already in place.
  box = { ...box, top: 2450, bottom: 2670 };
  const before = context.window.scrollY;
  returned = context.ensurePhotoVisible(0);
  assert.equal(scrolls.length, 1, 'A stale offscreen rect cannot reposition an already visible thumbnail again.');
  assert.equal(context.window.scrollY, before);
  assert.ok(returned.top > 0 && returned.bottom < 724);
}

function setup(path = '/fotografia/', { withHome = false, state = null, scroll = 240, storage = new Map(), storageBlocked = false, deferTraversal = false } = {}) {
  const window = new EventTarget();
  window.scrollX = 0;
  window.scrollY = scroll;
  window.scrollTo = ({ left = 0, top, behavior }) => {
    assert.equal(behavior, 'instant');
    window.scrollX = left;
    window.scrollY = top;
  };
  const entries = withHome ? [{ path: '/', document: 'home', state: null, scroll: 42, mode: 'auto' }] : [];
  entries.push({ path, document: 'gallery', state, scroll, mode: 'auto' });
  let cursor = entries.length - 1;
  const traversals = [];
  const photos = Array.from({ length: 20 }, (_, i) => ({ number: i + 1 }));
  const emit = index => window.dispatchEvent(Object.assign(new Event('photochange'), { detail: { index } }));
  function traverse(next) {
    const crossingDocuments = entries[cursor].document !== entries[next].document;
    entries[cursor].scroll = window.scrollY;
    if (crossingDocuments && entries[cursor].document === 'gallery') window.dispatchEvent(new Event('pagehide'));
    cursor = next;
    globalThis.location = new URL(entries[cursor].path, 'https://gilabert.design');
    // Native regression: restoration mode is captured before popstate.
    const restoreMode = entries[cursor].mode;
    if (entries[cursor].document === 'gallery') {
      if (crossingDocuments) window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
      window.dispatchEvent(new Event('popstate'));
    }
    if (restoreMode === 'auto') window.scrollY = entries[cursor].scroll;
  }
  const history = {
    get state() { return entries[cursor].state; },
    get scrollRestoration() { return entries[cursor].mode; },
    set scrollRestoration(mode) { entries[cursor].mode = mode; },
    pushState(state, _, path) {
      entries[cursor].scroll = window.scrollY;
      entries.splice(cursor + 1);
      entries.push({ path, document: 'gallery', state, scroll: window.scrollY, mode: entries[cursor].mode });
      cursor++;
      globalThis.location = new URL(path, location);
    },
    replaceState(state, _, path) {
      entries[cursor].state = state;
      if (path !== undefined) { entries[cursor].path = path; globalThis.location = new URL(path, location); }
    },
    back() { if (cursor > 0) { if (deferTraversal) traversals.push(cursor - 1); else traverse(cursor - 1); } },
    forward() { if (cursor + 1 < entries.length) { if (deferTraversal) traversals.push(cursor + 1); else traverse(cursor + 1); } }
  };
  Object.assign(globalThis, { window, history, location: new URL(path, 'https://gilabert.design'),
    sessionStorage: {
      getItem(key) { if (storageBlocked) throw new Error('Storage unavailable'); return storage.get(key) ?? null; },
      setItem(key, value) { if (storageBlocked) throw new Error('Storage unavailable'); storage.set(key, value); }
    } });
  const detail = {
    isOpen: false, selected: 0, returnScroll: scroll,
    open(index) { this.isOpen = true; this.selected = index; emit(index); },
    select(index) { this.selected = index; emit(index); },
    close() { window.scrollY = this.returnScroll; this.isOpen = false; emit(null); }
  };
  const { initial, restoreScroll } = connectPhotoLinks(photos, detail);
  return { window, history, detail, initial, restoreScroll, entries, storage, current: () => entries[cursor],
    finishTraversal() { assert.ok(traversals.length); traverse(traversals.shift()); } };
}

// history.back() completes in another task. A new tap can arrive after the
// return settles but before that old traversal has reached the gallery URL.
for (const decoding of [false, true]) {
  const test = setup('/fotografia/', { deferTraversal: true });
  test.detail.open(0);
  test.detail.close();
  assert.equal(location.pathname, '/fotografia/1');
  if (decoding) test.detail.isOpen = true;
  else test.detail.open(1);
  test.finishTraversal();
  await flush();
  assert.equal(test.detail.isOpen, true,
    'The previous dismissal must not cancel a new tap' + (decoding ? ' while it decodes.' : '.'));
  if (decoding) test.detail.open(1);
  assert.equal(location.pathname, '/fotografia/2');
  assert.equal(test.entries.length, 2, 'Repeated opening retains one gallery entry and one photo entry.');
  test.history.back();
  test.finishTraversal();
  await flush();
  assert.equal(test.detail.isOpen, false, 'A subsequent user Back still closes the new photo.');
  assert.equal(location.pathname, '/fotografia/');
  test.history.forward();
  test.finishTraversal();
  await flush();
  assert.equal(test.detail.selected, 1, 'Forward restores the new photo, not the old dismissal.');
}

// Close after browsing to photo 20 keeps its revealed position through Back.
{
  const test = setup();
  test.detail.open(0);
  test.detail.select(19);
  assert.equal(location.pathname, '/fotografia/20');
  test.detail.returnScroll = 9200;
  test.detail.close();
  assert.equal(location.pathname, '/fotografia/');
  assert.equal(test.window.scrollY, 9200);
  assert.equal(test.history.scrollRestoration, 'manual');
  assert.equal(test.entries[0].mode, 'manual');
  test.history.forward();
  await flush();
  assert.equal(test.detail.selected, 19);
  test.detail.select(4);
  test.detail.returnScroll = 1800;
  test.history.back();
  await flush();
  assert.equal(test.window.scrollY, 1800);
}

// Exact native failure: home -> gallery -> photo 1/5 -> close -> Back home ->
// Forward gallery -> Forward photo 5 -> browse 20 -> Close.
{
  const test = setup('/fotografia/', { withHome: true, scroll: 0 });
  test.detail.open(0);
  test.detail.select(4);
  test.detail.returnScroll = 1800;
  test.detail.close();
  assert.equal(test.window.scrollY, 1800);
  test.history.back();
  assert.equal(location.pathname, '/');
  assert.equal(test.history.scrollRestoration, 'auto', 'Homepage keeps browser-owned restoration.');
  assert.equal(test.window.scrollY, 42);
  assert.deepEqual(test.entries[1].state.fotografiaScroll, { x: 0, y: 1800 });
  test.history.forward();
  await flush();
  assert.equal(location.pathname, '/fotografia/');
  assert.equal(test.history.scrollRestoration, 'manual');
  test.restoreScroll(); // Gallery calls this after layout and before its entrance.
  assert.equal(test.window.scrollY, 1800);
  test.history.forward();
  await flush();
  assert.equal(location.pathname, '/fotografia/5');
  assert.equal(test.detail.selected, 4);
  test.detail.select(19);
  test.detail.returnScroll = 9200;
  test.detail.close();
  assert.equal(location.pathname, '/fotografia/');
  assert.equal(test.window.scrollY, 9200, 'Modal Back must not apply the older saved full-page position.');
}

// Direct-photo close replaces its URL, retaining the selected return position.
{
  const test = setup('/fotografia/5/');
  assert.equal(test.initial, 4);
  test.detail.open(test.initial);
  test.detail.returnScroll = 1800;
  test.detail.close();
  assert.equal(location.pathname, '/fotografia/');
  assert.equal(test.window.scrollY, 1800);
  assert.equal(test.history.scrollRestoration, 'manual');
  assert.equal(test.entries.length, 1);
}

// Cold gallery initialization restores saved coordinates only when geometry is ready.
{
  const test = setup('/fotografia/', { scroll: 0, state: { unrelated: 'retained', fotografiaScroll: { x: 0, y: 1800 } } });
  assert.equal(test.window.scrollY, 0, 'Connecting does not scroll before gallery layout.');
  test.restoreScroll();
  assert.equal(test.window.scrollY, 1800);
  test.window.scrollY = 2200;
  test.window.dispatchEvent(new Event('pagehide'));
  assert.equal(test.history.scrollRestoration, 'manual');
  assert.equal(test.history.state.unrelated, 'retained');
  assert.deepEqual(test.history.state.fotografiaScroll, { x: 0, y: 2200 });
}

// Reload may snapshot history.state before pagehide saves the latest position.
{
  const test = setup('/fotografia/', { scroll: 0, state: { fotografiaScroll: { x: 0, y: 1800 } } });
  const key = test.history.state.fotografiaScrollKey;
  assert.equal(typeof key, 'string');
  test.detail.open(0);
  assert.equal(test.history.state.fotografiaScrollKey, key, 'Photo entries inherit their gallery key.');
  test.detail.select(19);
  test.detail.returnScroll = 9200;
  test.detail.close();
  const reloadSnapshot = structuredClone(test.history.state);
  assert.equal(reloadSnapshot.fotografiaScroll.y, 1800);
  test.window.dispatchEvent(new Event('pagehide'));
  const reloaded = setup('/fotografia/', { scroll: 0, state: reloadSnapshot, storage: test.storage });
  reloaded.restoreScroll();
  assert.equal(reloaded.window.scrollY, 9200, 'The stable key finds the latest position despite an older reload state clone.');
}

// Separate gallery entries in the same tab must not share saved positions.
{
  const storage = new Map();
  const first = setup('/fotografia/', { scroll: 1700, storage });
  first.window.dispatchEvent(new Event('pagehide'));
  const firstState = structuredClone(first.history.state);
  const second = setup('/fotografia/', { scroll: 6400, storage });
  second.window.dispatchEvent(new Event('pagehide'));
  assert.notEqual(firstState.fotografiaScrollKey, second.history.state.fotografiaScrollKey);
  const restored = setup('/fotografia/', { scroll: 0, state: firstState, storage });
  restored.restoreScroll();
  assert.equal(restored.window.scrollY, 1700);
}

// Blocked session storage retains the existing history-state fallback.
{
  const test = setup('/fotografia/', { scroll: 0, storageBlocked: true, state: { fotografiaScroll: { x: 0, y: 1800 } } });
  test.restoreScroll();
  assert.equal(test.window.scrollY, 1800);
  test.window.scrollY = 2200;
  test.window.dispatchEvent(new Event('pagehide'));
  assert.equal(test.history.state.fotografiaScroll.y, 2200);
}

console.log('Photo links passed: offscreen reveal, native history lifecycle, reload snapshots, isolated gallery keys, storage fallback, cold/BFCache restoration, and independent homepage restoration.');
