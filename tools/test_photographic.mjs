import assert from 'node:assert/strict';
import { createPhotoExposure } from '../public/js/photographic-webgl.js';
import { develop } from '../public/js/photographic.js';

const contexts = [], canvases = [], frames = new Map();
let available = true, compiles = true, clock = 0, nextFrame = 0;
globalThis.window = { devicePixelRatio: 2 };
globalThis.performance = { now: () => clock };
globalThis.requestAnimationFrame = callback => { frames.set(++nextFrame, callback); return nextFrame; };
globalThis.cancelAnimationFrame = id => frames.delete(id);
function step(time) {
  clock = time;
  const pending = [...frames.values()];
  frames.clear();
  pending.forEach(callback => callback(time));
}
function node() {
  const names = new Set(), attributes = new Map(), children = new Map();
  return { style: { filter: '', opacity: '' }, complete: true, naturalWidth: 640, naturalHeight: 480, clientWidth: 300,
    classList: { add: name => names.add(name), remove: name => names.delete(name), contains: name => names.has(name) },
    setAttribute: (name, value) => attributes.set(name, value),
    querySelector: name => { if (!children.has(name)) children.set(name, node()); return children.get(name); },
    remove() { this.removed = true; }, parentElement: { append() {} } };
}
globalThis.document = {
  body: { append() {} },
  createElementNS: () => node(),
  createElement() {
    const canvas = node(), events = new Map();
    canvas.addEventListener = (name, callback) => events.set(name, callback);
    canvas.lose = () => events.get('webglcontextlost')();
    canvas.getContext = (type, options) => {
      if (!available) return null;
      const record = { options, uploads: 0, draws: 0, released: 0, textures: 0, buffers: 0, programs: 0, uniforms: new Map() };
      const gl = new Proxy({
        getShaderParameter: () => compiles,
        getProgramParameter: () => true,
        getAttribLocation: () => 0,
        getUniformLocation: (_, name) => name,
        createShader: () => ({}), createProgram: () => ({}), createBuffer: () => ({}), createTexture: () => ({}),
        texImage2D: () => record.uploads++, drawArrays: () => record.draws++,
        deleteTexture: () => record.textures++, deleteBuffer: () => record.buffers++, deleteProgram: () => record.programs++,
        uniform1f: (name, value) => record.uniforms.set(name, value),
        getExtension: () => ({ loseContext: () => record.released++ }), isContextLost: () => false
      }, { get: (target, name) => name in target ? target[name] : () => {} });
      contexts.push(record);
      return gl;
    };
    canvases.push(canvas);
    return canvas;
  }
};

// Texture upload happens once; animation only changes uniforms and draws.
const sourceImage = node();
const exposure = createPhotoExposure(sourceImage);
const context = contexts.at(-1), canvas = canvases.at(-1);
assert.equal(context.options.premultipliedAlpha, true, 'Safari must composite premultiplied pixels.');
for (const progress of [0, .2, .5]) assert.equal(exposure.update(progress, false), 0);
assert.equal(exposure.update(1, false), 1);
assert.equal(context.uploads, 1);
assert.equal(context.draws, 4);
assert.equal(context.uniforms.get('saturation'), 1);
assert.equal(context.uniforms.get('opacity'), 1);
// The original is already painted while an opaque canvas still covers it.
// Both remain present throughout the handoff, so cleanup cannot expose paper.
assert.equal(exposure.update(.92, false), 1);
assert.equal(canvas.style.opacity, 1);
let previousOpacity = 1;
for (const progress of [.94, .96, .98, 1]) {
  assert.equal(exposure.update(progress, false), 1);
  assert.ok(canvas.style.opacity <= previousOpacity);
  previousOpacity = canvas.style.opacity;
}
assert.equal(canvas.style.opacity, 0);
canvas.lose();
assert.equal(sourceImage.style.opacity, 1, 'Context loss reveals the source immediately, before the next frame.');
assert.equal(exposure.update(1, false), 1, 'A lost GPU context restores the actual photograph.');
assert.equal(canvas.hidden, true);
exposure.remove(); exposure.remove();
assert.equal(context.released, 1);
assert.equal(context.textures, 1);
assert.equal(context.buffers, 1);
assert.equal(context.programs, 1);
assert.equal(canvas.removed, true);

// Allocation limits and failed shaders release their slot for the next reveal.
const held = Array.from({ length: 6 }, () => createPhotoExposure(node()));
assert.ok(held.every(Boolean));
assert.equal(createPhotoExposure(node()), null);
held.forEach(value => value.remove());
compiles = false;
assert.equal(createPhotoExposure(node()), null);
assert.equal(contexts.at(-1).released, 1);
compiles = true;
available = false;
assert.equal(createPhotoExposure(node()), null);
available = true;

// Captions are hidden synchronously and stay hidden through their delay.
const caption = node();
const cancelCaption = develop([caption], { text: true, delay: 1400, duration: 1000 });
assert.equal(caption.style.opacity, 0);
assert.equal(caption.classList.contains('is-developing'), true);
cancelCaption();
assert.equal(caption.style.opacity, '');
assert.equal(caption.style.filter, '');
assert.equal(caption.classList.contains('is-developing'), false);
assert.equal(frames.size, 0);

// The third photograph starts 400ms after the first; cancellation is complete.
const photos = [node(), node(), node()];
const cancel = develop(photos, { delay: 0 });
const photoContexts = contexts.slice(-3);
step(399);
assert.ok(photoContexts[1].uniforms.get('opacity') > 0);
assert.equal(photoContexts[2].uniforms.get('opacity'), 0);
step(450);
assert.ok(photoContexts[2].uniforms.get('opacity') > 0);
cancel(); cancel();
assert.ok(photos.every(photo => photo.style.opacity === '' && photo.style.filter === '' && !photo.classList.contains('is-developing')));
assert.ok(photoContexts.every(record => record.released === 1));
assert.equal(frames.size, 0);

// Natural completion releases the canvas and restores the source image too.
clock = 0;
const completed = node();
develop([completed], { delay: 0 });
step(2400);
assert.equal(completed.style.opacity, '');
assert.equal(contexts.at(-1).released, 1);
assert.equal(frames.size, 0);
console.log('Photographic checks passed: premultiplied compositing, single upload, context loss, resource cleanup, initial hiding, stagger, interruption, and completion.');
