import { advanceSpring } from './fotografia-motion.js?v=49';

// One small spring loop for press feedback, independent of hover and navigation.
export function connectPressFeedback(reducedMotion) {
  const selector = 'a[data-page-link], .home-contact, .detail-close, .print';
  const states = new Map();
  const bindings = new Map();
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

  function wake() {
    if (!frame) { previous = performance.now(); frame = requestAnimationFrame(tick); }
  }

  function target(element, value) {
    if (reducedMotion.matches) return;
    const binding = bindings.get(element);
    if (binding) {
      binding.state.target = value;
      binding.wake();
      return;
    }
    if (!states.has(element)) states.set(element, { value: 1, target: 1, velocity: 0 });
    states.get(element).target = value;
    wake();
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
    bindings.forEach(function(binding) {
      binding.state.target = 1;
      binding.wake();
    });
  }
  window.addEventListener('pagehide', reset);
  reducedMotion.addEventListener('change', function() { if (reducedMotion.matches) reset(); });

  return {
    // A returning photo is drawn by the lightbox. Route native thumbnail input
    // to its live spring, then hand that same state back when the layer leaves.
    bind(element, state, animate) {
      states.delete(element);
      element.style.removeProperty('--press-scale');
      const binding = { state, wake: animate };
      bindings.set(element, binding);
      return function() {
        if (bindings.get(element) !== binding) return;
        bindings.delete(element);
        if (reducedMotion.matches) return;
        states.set(element, { ...state });
        element.style.setProperty('--press-scale', state.value);
        wake();
      };
    },
    take(element) {
      const state = bindings.get(element)?.state || states.get(element) || { value: 1, velocity: 0 };
      bindings.delete(element);
      states.delete(element);
      element.style.removeProperty('--press-scale');
      if (pressed?.element === element) pressed = null;
      return { value: state.value, velocity: state.velocity };
    }
  };
}
