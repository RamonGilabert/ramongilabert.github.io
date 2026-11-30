import assert from 'node:assert/strict';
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
