import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { createPageTransitions } from '../public/js/page-transitions.js';

const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const event = (type, properties = {}) => Object.assign(new Event(type), properties);
function classes(...initial) {
  const values = new Set(initial);
  return {
    add: (...names) => names.forEach(name => values.add(name)),
    remove: (...names) => names.forEach(name => values.delete(name)),
    contains: name => values.has(name)
  };
}
function element(top, className = 'home-line') {
  const animations = [];
  return {
    classList: classes(className), style: {}, offsetHeight: 20, removed: false,
    contains(node) { return node === this || node === this.link; },
    getBoundingClientRect: () => ({ top, left: 40, bottom: top + 20, width: 300, height: 20 }),
    getAnimations: () => animations.filter(animation => !animation.cancelled),
    animate(frames, options) {
      const animation = { frames, options, finished: Promise.resolve(), cancelled: false,
        cancel() { this.cancelled = true; } };
      animations.push(animation);
      return animation;
    },
    setAttribute() {}, remove() { this.removed = true; }, animations
  };
}
function setup(parts = [], reduced = false) {
  const root = { dataset: {}, classList: classes('is-entering') };
  const document = new EventTarget();
  const window = new EventTarget();
  const storage = new Map();
  const visits = [];
  Object.assign(document, {
    documentElement: root,
    querySelectorAll: () => parts
  });
  Object.assign(globalThis, {
    document, window, innerHeight: 900,
    getComputedStyle: () => ({ opacity: '1', visibility: 'visible' }),
    sessionStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    location: { assign: href => visits.push(href) }
  });
  const settings = { effect: 'detail' };
  const motion = { matches: reduced };
  return { root, document, window, settings, motion, storage, visits,
    arrive: createPageTransitions(settings, motion) };
}

// Preserve approved text timing while photographs receive their own stagger.
{
  const text = [element(20), element(40), element(60)];
  const photos = Array.from({ length: 6 }, (_, i) => element(100 + i * 30, 'photograph'));
  const test = setup([...text, ...photos]);
  await test.arrive();
  assert.deepEqual(text.map(part => part.animations[0].options.delay), [0, 70, 140]);
  assert.deepEqual(photos.map(part => part.animations[0].options.delay), [140, 320, 500, 680, 860, 860]);
  assert.ok([...text, ...photos].every(part => part.animations[0].options.duration === 640));
  assert.ok([...text, ...photos].every(part => part.animations[0].frames.every(frame => !('transform' in frame))));
  assert.equal(test.root.classList.contains('is-entering'), false);
}

// Text retains its exit; photo exits start gently and last longer.
{
  const parts = [element(20), element(40), element(60)];
  const photos = [element(100, 'photograph'), element(200, 'photograph')];
  const test = setup([...parts, ...photos]);
  const click = event('click', { button: 0 });
  Object.defineProperty(click, 'target', { value: { closest: () => ({ href: '/fotografia/' }) } });
  test.document.dispatchEvent(click);
  assert.deepEqual(test.visits, []);
  await flush();
  assert.deepEqual(parts.map(part => part.animations[0].options.delay), [0, 55, 110]);
  assert.ok(parts.every(part => part.animations[0].options.duration === 480));
  assert.ok(parts.every(part => part.animations[0].options.easing === 'cubic-bezier(.22, 1, .36, 1)'));
  assert.deepEqual(photos.map(part => part.animations[0].options.delay), [165, 220]);
  assert.ok(photos.every(part => part.animations[0].options.duration === 650));
  assert.ok(photos.every(part => part.animations[0].options.easing === 'cubic-bezier(.4, 0, .2, 1)'));
  assert.deepEqual(test.visits, ['/fotografia/']);
  assert.equal(test.storage.size, 0, 'Navigation does not save retired transition preferences.');
}

// The clicked label is last, with the other lines ordered toward the click.
for (const selectedIndex of [1, 2]) {
  const parts = [element(20), element(40), element(60), element(80)];
  const selected = parts[selectedIndex];
  // Cover both the homepage anchor and the 404's nested Ramon Gilabert link.
  const link = selectedIndex === 2 ? selected : { getBoundingClientRect: selected.getBoundingClientRect };
  link.href = selectedIndex === 2 ? '/fotografia/' : '/';
  selected.link = link;
  const test = setup(parts);
  const click = event('click', { button: 0 });
  Object.defineProperty(click, 'target', { value: { closest: () => link } });
  test.document.dispatchEvent(click);
  await flush();
  const delays = parts.map(part => part.animations[0].options.delay);
  assert.deepEqual(delays, selectedIndex === 2 ? [0, 55, 165, 110] : [55, 165, 110, 0]);
  assert.ok(parts.every(part => part.animations[0].options.duration === 480));
  assert.deepEqual(test.visits, [link.href]);
}

// Gallery photos fade for longer than text. The nested credit must finish last,
// including a crowded viewport where the normal stagger has reached its cap.
{
  const parts = [element(20, 'intro-line'), element(40, 'intro-line'), element(60, 'intro-line')];
  const selected = element(80, 'intro-line');
  const link = { href: '/', getBoundingClientRect: selected.getBoundingClientRect };
  selected.link = link;
  const photos = Array.from({ length: 6 }, (_, index) => element(100 + index * 100, 'photograph'));
  const test = setup([...parts, selected, ...photos]);
  const click = event('click', { button: 0 });
  Object.defineProperty(click, 'target', { value: { closest: () => link } });
  test.document.dispatchEvent(click);
  await flush();
  const timing = part => part.animations[0].options;
  const end = part => timing(part).delay + timing(part).duration;
  assert.equal(timing(photos.at(-1)).delay, 0, 'The farthest photo starts the departure.');
  assert.ok([...parts, ...photos].every(part => timing(selected).delay > timing(part).delay));
  assert.equal(end(selected), Math.max(...[...parts, ...photos].map(end)) + 55,
    'The clicked credit remains last despite the longer photo fades.');
  assert.ok(photos.every(photo => timing(photo).duration === 650));
  assert.deepEqual(test.visits, ['/']);
}

// Reduced motion and modified clicks retain immediate native navigation.
for (const properties of [{}, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { button: 1 }]) {
  const link = element(20);
  link.href = '/fotografia/';
  const test = setup([link], Object.keys(properties).length === 0);
  const click = event('click', { button: 0, ...properties });
  Object.defineProperty(click, 'target', { value: { closest: () => link } });
  test.document.dispatchEvent(click);
  await flush();
  assert.equal(link.animations.length, 0);
  assert.equal(test.root.classList.contains('is-leaving'), false);
}

// BFCache must prepare the entrance again, after session settings restore.
{
  const parts = [element(20), element(40)];
  const test = setup(parts);
  let preparations = 0, developments = 0;
  test.arrive.onRestore(() => {
    preparations++;
    return test.arrive(test.settings.effect === 'page' ? () => { developments++; } : null);
  });
  test.window.addEventListener('pageshow', () => { test.settings.effect = 'page'; });
  test.window.dispatchEvent(event('pageshow', { persisted: true }));
  assert.equal(test.root.classList.contains('is-entering'), true);
  assert.equal(preparations, 0);
  await flush();
  assert.equal(preparations, 1);
  assert.equal(developments, 1);
  assert.equal(parts[0].animations.length, 0);
  assert.equal(test.root.classList.contains('is-entering'), false);
  test.window.dispatchEvent(event('pageshow', { persisted: false }));
  await flush();
  assert.equal(preparations, 1, 'Cold arrivals are initialized by their page, never twice.');
}

// Restoring a faded-away page cancels its retained exit and replays the stagger.
{
  const parts = [element(20), element(40)];
  const test = setup(parts);
  test.arrive.onRestore(() => test.arrive());
  const click = event('click', { button: 0 });
  Object.defineProperty(click, 'target', { value: { closest: () => ({ href: '/fotografia/' }) } });
  test.document.dispatchEvent(click);
  await flush();
  assert.equal(parts[0].animations[0].cancelled, false);
  test.window.dispatchEvent(event('pageshow', { persisted: true }));
  assert.equal(parts[0].animations[0].cancelled, true);
  await flush();
  assert.deepEqual(parts.map(part => part.animations.at(-1).options.delay), [0, 70]);
  assert.equal(test.root.classList.contains('is-leaving'), false);
}

// Direct-photo initialization runs once on cold arrival and on an explicit replay.
for (const reduced of [false, true]) {
  const parts = [element(20)];
  const test = setup(parts, reduced);
  let opened = 0;
  const enterPhoto = () => test.arrive(null, async () => { opened++; });
  test.arrive.onRestore(enterPhoto);
  await enterPhoto();
  assert.equal(opened, 1);
  test.window.dispatchEvent(event('pageshow', { persisted: true }));
  await flush();
  assert.equal(opened, 2);
  assert.equal(test.root.classList.contains('is-entering'), false);
  if (reduced) assert.equal(parts[0].animations.length, 0);
}

// A pending initialization from an old entrance cannot restart its fade later.
{
  const part = element(20);
  const test = setup([part]);
  let release;
  const old = test.arrive(null, () => new Promise(resolve => { release = resolve; }));
  test.arrive.onRestore(() => test.arrive());
  test.window.dispatchEvent(event('pageshow', { persisted: true }));
  await flush();
  const count = part.animations.length;
  release();
  await old;
  assert.equal(part.animations.length, count);
}

// Retired preferences cannot resurrect old layouts/headers or replace DOM entrances.
{
  const part = element(20);
  const test = setup([part]);
  test.storage.set('page-transition-v2', 'wipe');
  test.storage.set('page-arrival', 'wipe');
  test.storage.set('site-header', 'space');
  test.storage.set('header-spacing', 'spacious');
  test.storage.set('header-label', 'on');
  test.storage.set('home-layout', 'corners');
  test.storage.set('credit-dash', 'on');
  const source = await fs.readFile(new URL('../public/js/site-head.js', import.meta.url), 'utf8');
  vm.runInNewContext(source, { document: test.document, window: test.window,
    sessionStorage: globalThis.sessionStorage, matchMedia: () => test.motion });
  assert.deepEqual(test.root.dataset, {}, 'The saved homepage layout is retired.');
  let skipped = 0;
  for (const type of ['pageswap', 'pagereveal']) {
    test.window.dispatchEvent(event(type, { activation: { navigationType: 'traverse' }, viewTransition: { skipTransition: () => { skipped++; } } }));
  }
  assert.equal(skipped, 2);
  assert.equal(test.root.classList.contains('is-entering'), true, 'Only prepared DOM entrance may reveal cold history.');
  assert.equal(test.root.dataset.historyTransition, undefined);
  await test.arrive();
  assert.equal(part.animations[0].options.duration, 640);
  let delay;
  test.arrive.onRestore(() => test.arrive(value => { delay = value; }));
  test.window.dispatchEvent(event('pageshow', { persisted: true }));
  await flush();
  assert.equal(delay, 0, 'Development replay has no retired wipe delay.');
}

console.log('Page transitions passed: text/photo staggering, gentle photo exits, BFCache fade/development, direct photos, stale arrivals, reduced motion, retired preference isolation, and cold-history snapshot prevention.');
