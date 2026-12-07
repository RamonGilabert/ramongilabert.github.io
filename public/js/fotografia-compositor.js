import { advanceSpring } from './fotografia-motion.js?v=87';

// Keep the existing controller authoritative. These copies describe only the
// uninterrupted tail of its springs, sampled for the browser's compositor.
export function sampleSpringFrames(specifications, project, { sampleRate = 120, maxDuration = 3000 } = {}) {
  const states = specifications.map(({ state }) => ({ ...state }));
  const samples = [{ ...project(states, 0), offset: 0 }];
  const seconds = 1 / sampleRate;
  const limit = Math.max(1, Math.ceil(maxDuration / 1000 * sampleRate));
  let moving = states.some(state => state.value !== state.target || state.velocity !== 0);
  let count = 0;
  while (moving && count < limit) {
    moving = false;
    states.forEach((state, index) => {
      const { frequency = 18, damping = 1, min = -Infinity, max = Infinity } = specifications[index];
      advanceSpring(state, seconds, frequency, damping);
      if (state.value < min || state.value > max) {
        state.value = Math.max(min, Math.min(max, state.value));
        state.velocity = 0;
      }
      moving = state.value !== state.target || state.velocity !== 0 || moving;
    });
    count++;
    samples.push({ ...project(states, count * seconds), offset: count });
  }
  if (!count) return { keyframes: samples, duration: 0, settled: true };
  samples.forEach(sample => { sample.offset /= count; });
  return { keyframes: samples, duration: count * seconds * 1000, settled: !moving };
}

export function createSpringCompositor() {
  const entries = new Map();

  function remove(element) {
    const entry = entries.get(element);
    if (!entry) return;
    entries.delete(element);
    if (entry.animation) {
      entry.animation.onfinish = null;
      entry.animation.cancel();
    }
  }

  return {
    // The caller's key covers geometry and projection mode. Spring targets
    // and integration parameters are included here; current values are not,
    // so the canonical rAF updates do not restart the compositor every frame.
    update(element, key, specifications, project, now) {
      if (typeof element.animate !== 'function') { remove(element); return null; }
      const signature = JSON.stringify([key, specifications.map(({ state, frequency = 18, damping = 1, min, max }) =>
        [state.target, frequency, damping, min, max])]);
      const previous = entries.get(element);
      if (previous?.signature === signature) return previous.animation;
      remove(element);
      const segment = sampleSpringFrames(specifications, project);
      const entry = { signature, animation: null };
      entries.set(element, entry);
      if (!segment.duration || !segment.settled) return null;
      let animation;
      try {
        animation = element.animate(segment.keyframes, {
          duration: segment.duration, easing: 'linear', fill: 'both'
        });
        // rAF timestamps and document.timeline.currentTime share an origin.
        // Explicit alignment avoids restarting time at the next paint.
        if (Number.isFinite(now)) animation.startTime = now;
      } catch {
        // Unsupported Web Animations implementations retain the inline,
        // controller-rendered frame without interrupting input handling.
        if (animation) animation.cancel();
        return null;
      }
      entry.animation = animation;
      animation.onfinish = () => {
        if (entries.get(element) !== entry) return;
        animation.onfinish = null;
        entry.animation = null;
        animation.cancel();
        // Retain the completed signature, not the animation, until a new
        // target or explicit invalidation. Idle rAF work cannot restart it.
      };
      return animation;
    },
    remove,
    clear() { [...entries.keys()].forEach(remove); },
    get size() { return [...entries.values()].filter(entry => entry.animation).length; }
  };
}
