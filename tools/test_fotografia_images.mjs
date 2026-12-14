import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { createThumbnailLoader } from '../public/js/fotografia-images.js';

const observed = new Set();
let intersect;
globalThis.IntersectionObserver = class {
  constructor(notify) { intersect = target => notify([{ target, isIntersecting: true }]); }
  observe(target) { observed.add(target); }
  unobserve(target) { observed.delete(target); }
};
globalThis.window = new EventTarget();
const timers = new Map();
let nextTimer = 0;
globalThis.setTimeout = fn => { timers.set(++nextTimer, fn); return nextTimer; };
globalThis.clearTimeout = id => timers.delete(id);
const loadThumbnail = createThumbnailLoader();
const figure = { classList: new Set() };
figure.classList.remove = figure.classList.delete;
const image = Object.assign(new EventTarget(), {
  style: {}, getAttribute(key) { return this[key]; }, removeAttribute(key) { delete this[key]; }
});
const photo = { src: 'images/print-1280.webp', srcset: 'images/print-640.webp 640w, images/print-1280.webp 1280w' };
const jpeg = '/fotografia/share/print.jpg';
const signal = type => image.dispatchEvent(new Event(type));

loadThumbnail(image, photo, jpeg, figure);
assert.equal(image.srcset, photo.srcset);
signal('error');
assert.equal(image.src, jpeg);
assert.equal(image.srcset, undefined);
assert.equal(figure.classList.has('unavailable'), false);
signal('load');
assert.equal(image.style.visibility, '');
assert.equal(timers.size, 0);

// Exhaust both sources, then re-enter the viewport. Observation stays active
// until a successful load, so a persistent failure cannot loop on observe().
const secondImage = Object.assign(new EventTarget(), {
  style: {}, getAttribute: image.getAttribute, removeAttribute: image.removeAttribute
});
loadThumbnail(secondImage, photo, jpeg, figure);
function failBoth() {
  secondImage.dispatchEvent(new Event('error'));
  secondImage.dispatchEvent(new Event('error'));
  assert.ok(figure.classList.has('unavailable'));
  assert.ok(observed.has(figure));
}
failBoth();
intersect(figure);
assert.equal(timers.size, 1);
[...timers.values()][0]();
assert.equal(secondImage.srcset, photo.srcset);
assert.equal(secondImage.src, photo.src);
failBoth();
assert.equal(timers.size, 0);

window.dispatchEvent(new Event('online'));
assert.equal(secondImage.src, photo.src);
failBoth();
window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
assert.equal(secondImage.src, photo.src);
secondImage.dispatchEvent(new Event('load'));
assert.equal(figure.classList.has('unavailable'), false);
assert.equal(secondImage.style.visibility, '');
assert.equal(observed.size, 0);
assert.equal(image.src, jpeg, 'Reconnecting leaves the already recovered photograph alone.');
console.log('Thumbnail recovery passed for responsive source failure, JPEG fallback, re-entry and reconnection.');

// Exercise the actual gallery handlers with delayed load and decode events.
const gallery = await fs.readFile(new URL('../public/js/fotografia.js', import.meta.url), 'utf8');
const section = gallery.slice(gallery.indexOf('  // MARK: - Photographic development'), gallery.indexOf('  // MARK: - The location rail'));
const classes = () => {
  const values = new Set();
  return { add: name => values.add(name), contains: name => values.has(name), remove: name => values.delete(name) };
};
const calls = [];
let leave;
function record(elements, options) {
  const call = { elements, options, stopped: false };
  calls.push(call);
  return () => { call.stopped = true; };
}
const context = vm.createContext({
  window: { scrollY: 12000, innerHeight: 844 }, document: { documentElement: { classList: classes() } },
  roomTop: 0, driftAt: () => 0, clamp: (n, min, max) => Math.max(min, Math.min(n, max)),
  detail: { isOpen: false }, reducedMotion: { matches: false }, settings: { effect: 'page', red: false },
  entranceVersion: 0, cancelDevelopment() {}, performance: { now: () => 100 },
  photographs: [], introduction: { children: [] }, arrive: reveal => reveal(0),
  develop: record, developText: record,
  IntersectionObserver: class {
    constructor(callback) { leave = target => callback([{ target, isIntersecting: false }]); }
    observe() {} unobserve() {} disconnect() {}
  }
});
vm.runInContext(section, context);
function thumbnail(y = 12200) {
  const element = { classList: classes() };
  const image = Object.assign(new EventTarget(), { complete: true, naturalWidth: 640, decode: async () => {} });
  const photo = { element, image, caption: {}, y, height: 300 };
  context.watchThumbnail(photo);
  return { ...photo, pending: () => element.classList.contains('is-pending'), load: () => image.dispatchEvent(new Event('load')) };
}
const first = thumbnail();
context.photographs.push(first);
await context.enterGallery();
first.load();
assert.equal(calls.length, 3, 'The entrance already developed this print and caption.');
assert.equal(first.pending(), false);
calls.length = 0;

const delayed = thumbnail();
let finishDecode;
delayed.image.decode = () => new Promise(resolve => { finishDecode = resolve; });
delayed.load();
assert.ok(delayed.pending(), 'The full-color bitmap cannot paint while decode is pending.');
assert.equal(calls.length, 0);
finishDecode();
await new Promise(resolve => setImmediate(resolve));
assert.equal(delayed.pending(), false);
assert.equal(calls[0].elements[0], delayed.image);
assert.equal(calls[0].options.delay, 0);
assert.equal(calls[1].elements[0], delayed.caption);
assert.equal(calls[1].options.delay, 1400);
assert.equal(calls[1].options.duration, 1000);
const adjacent = thumbnail(12600);
adjacent.load();
await new Promise(resolve => setImmediate(resolve));
assert.equal(calls[2].options.delay, 200);
assert.equal(calls[3].options.delay, 1600);
leave(delayed.element);
assert.ok(calls[0].stopped && calls[1].stopped && !calls[2].stopped);
context.stopEntrance();
assert.ok(calls.every(call => call.stopped));

delayed.load();
const passed = thumbnail();
passed.image.decode = () => new Promise(resolve => { finishDecode = resolve; });
passed.load();
context.window.scrollY += 2000;
finishDecode();
await new Promise(resolve => setImmediate(resolve));
assert.equal(passed.pending(), false);
assert.equal(calls.length, 4, 'A swipe during decode cannot start an offscreen exposure.');
context.window.scrollY -= 2000;
const prefetch = thumbnail(18500);
prefetch.load();
context.reducedMotion.matches = true;
const reduced = thumbnail();
reduced.load();
context.reducedMotion.matches = false;
context.detail.isOpen = true;
const covered = thumbnail();
covered.load();
await new Promise(resolve => setImmediate(resolve));
assert.ok([prefetch, reduced, covered].every(print => !print.pending()));
assert.equal(calls.length, 4, 'Source upgrades, prefetch, reduced motion and lightbox returns skip development.');
console.log('Late gallery development passed for delayed decoding, one-time exposure, caption timing and cleanup.');
