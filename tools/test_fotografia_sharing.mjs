import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { connectPhotoSharing } from '../public/js/fotografia-sharing.js';

const manifest = JSON.parse(await fs.readFile(new URL('../public/fotografia/photos.json', import.meta.url)));
// Different manifest order and permanent numbers guard against index-based URLs.
const photos = [manifest.at(-1), manifest[0], manifest[1]].map(photo => ({
  ...photo, ratio: photo.height / photo.width, image: { alt: photo.alt }
}));
const template = await fs.readFile(new URL('../public/fotografia/index.html', import.meta.url), 'utf8');
const nodes = new Map();
for (const match of template.matchAll(/<meta (property|name)=['"]([^'"]+)['"] content=['"]([^'"]*)['"]>/g)) {
  nodes.set(`meta[${match[1]}="${match[2]}"]`, { value: match[3], setAttribute(name, value) { this.value = String(value); } });
}
nodes.set('link[rel="canonical"]', { value: '', setAttribute(name, value) { this.value = value; } });
globalThis.document = { title: '', querySelector(selector) { return nodes.get(selector); } };
globalThis.window = new EventTarget();
const read = selector => nodes.get(selector).value;
const meta = name => read(`meta[property="${name}"]`);
const select = index => {
  const event = new Event('photochange'); event.detail = { index }; window.dispatchEvent(event);
};
connectPhotoSharing(photos, 0);
assert.equal(meta('og:image'), `https://gilabert.design/fotografia/share/${photos[0].id}.jpg`,
  'A direct photo route initializes browser sharing before its first interaction.');
for (const index of [0, 2, 1, 2]) {
  select(index);
  const photo = photos[index];
  assert.equal(meta('og:image'), `https://gilabert.design/fotografia/share/${photo.id}.jpg`);
  assert.equal(read('meta[name="twitter:image"]'), meta('og:image'));
  assert.equal(meta('og:url'), `https://gilabert.design/fotografia/${photo.number}`);
  assert.equal(read('link[rel="canonical"]'), meta('og:url'));
  const description = photo.location + ' · ' + photo.latitude.toFixed(6) + ', ' +
    photo.longitude.toFixed(6) + ' · ' + photo.lens;
  assert.equal(meta('og:description'), description);
  assert.equal(meta('og:image:alt'), description);
  assert.equal(read('meta[name="twitter:description"]'), description);
  assert.equal(read('meta[name="twitter:image:alt"]'), description);
  assert.equal(meta('og:image:height'), String(Math.round(1280 * photo.ratio)));
  assert.equal(document.title, photo.location + ' — Ramon Gilabert');
}
select(null);
assert.equal(meta('og:image'), 'https://gilabert.design/fotografia/share/gallery.jpg');
assert.equal(meta('og:url'), 'https://gilabert.design/fotografia/');
assert.equal(meta('og:image:width'), '1200');
assert.equal(meta('og:image:height'), '630');
assert.equal(read('meta[name="twitter:image"]'), meta('og:image'));
assert.equal(document.title, 'Fotografia — Ramon Gilabert');
const galleryAlt = 'Valley Gallery, Naoshima · 34.447899, 133.989434 · Summicron-M 90mm f/2 | ' +
  'Hiroshi Sugimoto Gallery, Naoshima · 34.448607, 133.993964 · Summicron-M 90mm f/2';
assert.equal(meta('og:image:alt'), galleryAlt);
assert.equal(read('meta[name="twitter:image:alt"]'), galleryAlt);
assert.equal(meta('og:description'), 'Freezing time. Photographs from travels and experiences.');
photos[0].longitude = null;
photos[0].lens = '';
select(0);
assert.equal(meta('og:image:alt'), photos[0].location, 'Incomplete coordinates and unknown lenses are omitted.');
console.log('Sharing checks passed: direct photo, browsing, permanent numbers, closing, and reopening.');
