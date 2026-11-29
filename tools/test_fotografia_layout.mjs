import assert from 'node:assert/strict';
import { followingTop, parallaxRange } from '../public/js/fotografia-layout.js';

// Every pair keeps its visible gap throughout scrolling, across tall and short
// windows. Equal speeds must give exactly the requested spacing at every point.
for (const viewport of [568, 720, 1260, 1800]) {
  for (const a of [0, .06, .16, .22, .32]) {
    for (const b of [0, .06, .16, .22, .32]) {
      const first = { y: 160, height: 350, speed: a };
      const second = { height: 480, speed: b };
      const top = followingTop(first, second, 64, viewport);
      for (let bottom = 0; bottom <= viewport; bottom += viewport / 20) {
        const scroll = first.y + (first.height * (1 - a / 2) + a * viewport / 2 - bottom) / (1 - a);
        const next = (top - scroll) * (1 - b) + b * (viewport - second.height) / 2;
        assert.ok(next - bottom >= 64 - 1e-8);
        if (a === b) assert.ok(Math.abs(next - bottom - 64) < 1e-8);
      }
    }
  }
}
const equal = { y: 0, height: 350, speed: .22 };
assert.ok(Math.abs(followingTop(equal, equal, 52, 568) - followingTop(equal, equal, 52, 1800)) < 1e-8);

// Native scroll timelines must reproduce the old drift, including both clamps.
for (const viewport of [568, 844, 1100]) for (const height of [160, 500, 1400]) {
  const photo = { y: 1200, height, speed: .22 };
  photo.range = ((viewport + height) / 2 + 200) * photo.speed / (1 - photo.speed);
  const roomTop = 340;
  const { start, end } = parallaxRange(photo, roomTop, viewport);
  for (let scroll = 0; scroll < 4000; scroll += 31) {
    const progress = Math.max(0, Math.min(1, (scroll - start) / (end - start)));
    const native = -photo.range + 2 * photo.range * progress;
    const original = Math.max(-photo.range, Math.min(photo.range,
      (scroll + viewport / 2 - roomTop - photo.y - height / 2) * photo.speed));
    assert.ok(Math.abs(native - original) < 1e-8);
  }
}
console.log('Layout checks passed: visible separation and equivalent native parallax.');
