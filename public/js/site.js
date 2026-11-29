import { develop } from './photographic.js?v=47';
import { createPageTransitions } from './page-transitions.js?v=57';
import { connectPressFeedback } from './press.js?v=70';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
export const pressFeedback = connectPressFeedback(reducedMotion);
const home = document.body.classList.contains('home');
// The approved page entrance and homepage layout do not depend on old previews.
export const settings = { red: false, effect: 'page' };

const panel = document.createElement('dialog');
panel.className = 'shortcuts';
panel.setAttribute('aria-label', 'Keyboard shortcuts');
panel.innerHTML = `<div class="shortcuts-heading"><p>Shortcuts</p><button type="button">Close</button></div>
  <dl>
    <dt>K</dt><dd>Show shortcuts</dd>
    <dt>0</dt><dd>Show the grid</dd>
    <dt>9</dt><dd>Reload and replay this treatment</dd>
    <dt>R</dt><dd class="shortcut-red"></dd>
  </dl>
  <p class="shortcuts-section">Fotografia</p><dl>
    <dt>G</dt><dd>Gallery / contact sheet</dd>
    <dt>L</dt><dd>Cycle captions</dd>
    <dt>2</dt><dd>Cycle mobile layouts</dd>
  </dl>
  <p class="shortcuts-section">Photograph detail</p><dl>
    <dt>B</dt><dd>Light / dark background</dd>
    <dt>← →</dt><dd>Previous / next photograph</dd>
    <dt>Esc</dt><dd>Close</dd>
  </dl>`;
document.body.append(panel);
function announce(message) {
  const status = document.querySelector('.announcement');
  if (status) status.textContent = message;
}
function updateShortcuts() {
  panel.querySelector('.shortcut-red').textContent = 'Development tint: ' + (settings.red ? 'red' : 'off');
}
export function developText(elements, options = {}) {
  return develop(Array.from(elements), { text: true, red: () => settings.red, duration: 1800, stagger: 140, ...options });
}
panel.querySelector('button').addEventListener('click', () => panel.close());
panel.addEventListener('click', function(event) {
  const box = panel.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) panel.close();
});
document.addEventListener('keydown', function(event) {
  if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || event.isComposing ||
    event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
  const key = event.key.toLowerCase();
  if (key === 'k' || panel.open && key === 'escape') {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (panel.open) panel.close();
    else { updateShortcuts(); panel.showModal(); }
    return;
  }
  if (panel.open) {
    if (key === 'tab') { event.preventDefault(); panel.querySelector('button').focus(); }
    event.stopImmediatePropagation();
    return;
  }
  if (key === '9') {
    event.preventDefault();
    window.scrollTo({ top: 0, behavior: 'instant' });
    location.reload();
  }
  if (key === 'r') {
    event.preventDefault();
    settings.red = !settings.red;
    announce(settings.red ? 'Red development tint on' : 'Red development tint off');
  }
  if (key === '0' && home) {
    event.preventDefault();
    document.body.classList.toggle('has-grid-guides');
  }
}, { capture: true });

export const arrive = createPageTransitions(settings, reducedMotion);
