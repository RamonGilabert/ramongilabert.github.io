import { advanceSpring } from './fotografia-motion.js?v=49';

// One small spring loop for press feedback, independent of hover and navigation.
export function connectPressFeedback(reducedMotion) {
  const selector = 'a[data-page-link], .home-contact, .detail-close, .print';
  const states = new Map();
  let pressed = null, frame = 0, previous = 0;

  function tick(now) {
    frame = 0;
    const seconds = Math.min((now - previous) / 1000, .05);
    previous = now;
    let moving = false;
    for (const [element, state] of states) {
      moving = advanceSpring(state, seconds, 38) || moving;
      if (state.value === 1 && state.target === 1) {
        element.style.removeProperty('--press-scale');
        states.delete(element);
      } else element.style.setProperty('--press-scale', state.value);
    }
    if (moving) frame = requestAnimationFrame(tick);
  }

  function target(element, value) {
    if (reducedMotion.matches) return;
    if (!states.has(element)) states.set(element, { value: 1, target: 1, velocity: 0 });
    states.get(element).target = value;
    if (!frame) { previous = performance.now(); frame = requestAnimationFrame(tick); }
  }

  function release() {
    if (!pressed) return;
    target(pressed.element, 1);
    pressed = null;
  }

  document.addEventListener('pointerdown', function(event) {
    if (!event.isPrimary || event.button !== 0) return;
    const element = event.target.closest(selector);
    if (!element) return;
    release();
    pressed = { element, id: event.pointerId, x: event.clientX, y: event.clientY };
    target(element, .97);
  }, { passive: true });
  document.addEventListener('pointermove', function(event) {
    if (pressed?.id === event.pointerId && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 8) release();
  }, { passive: true });
  for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, function(event) {
    if (pressed?.id === event.pointerId) release();
  }, { passive: true });
  document.addEventListener('keydown', function(event) {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || !['Enter', ' '].includes(event.key)) return;
    const element = event.target.closest(selector);
    if (!element || event.key === ' ' && element.tagName === 'A') return;
    release();
    pressed = { element, key: event.key };
    target(element, .97);
  });
  document.addEventListener('keyup', function(event) { if (pressed?.key === event.key) release(); });
  document.addEventListener('focusout', function(event) { if (pressed?.element === event.target) release(); });
  window.addEventListener('blur', release);

  function reset() {
    cancelAnimationFrame(frame); frame = 0; pressed = null;
    states.forEach((state, element) => element.style.removeProperty('--press-scale'));
    states.clear();
  }
  window.addEventListener('pagehide', reset);
  reducedMotion.addEventListener('change', function() { if (reducedMotion.matches) reset(); });

  return {
    take(element) {
      const state = states.get(element) || { value: 1, velocity: 0 };
      states.delete(element);
      element.style.removeProperty('--press-scale');
      if (pressed?.element === element) pressed = null;
      return { value: state.value, velocity: state.velocity };
    }
  };
}
