// A critically damped spring: a soft landing without overshoot.
export function settle(t) {
  t = Math.max(0, Math.min(1, t));
  return (1 - (1 + 8 * t) * Math.exp(-8 * t)) / (1 - 9 * Math.exp(-8));
}

// Exact spring step, critically damped by default. Optional lower damping
// gives photo scale a small rebound while preserving interruption velocity.
export function advanceSpring(state, seconds, frequency = 18, damping = 1) {
  const distance = state.value - state.target;
  if (damping < 1) {
    const decayRate = damping * frequency;
    const angular = frequency * Math.sqrt(1 - damping * damping);
    const decay = Math.exp(-decayRate * seconds);
    const sine = Math.sin(angular * seconds), cosine = Math.cos(angular * seconds);
    const coefficient = (state.velocity + decayRate * distance) / angular;
    state.value = state.target + decay * (distance * cosine + coefficient * sine);
    state.velocity = decay * (state.velocity * cosine -
      (decayRate * state.velocity + frequency * frequency * distance) / angular * sine);
  } else {
    const velocity = state.velocity + frequency * distance;
    const decay = Math.exp(-frequency * seconds);
    state.value = state.target + (distance + velocity * seconds) * decay;
    state.velocity = (state.velocity - frequency * velocity * seconds) * decay;
  }
  if (Math.abs(state.value - state.target) < .001 && Math.abs(state.velocity) < .01) {
    state.value = state.target;
    state.velocity = 0;
    return false;
  }
  return true;
}

export function swipeTarget(position, velocity, start, count) {
  const projected = position + velocity * .18 - start;
  const direction = Math.abs(projected) > .22 ? Math.sign(projected) : 0;
  return Math.max(0, Math.min(count - 1, start + direction));
}

// Direction belongs to the whole wheel gesture, including its inertial tail.
// A new physical phase can change direction immediately; inertia cannot.
export function createWheelDirection() {
  let stroke;
  return {
    reset() { stroke = null; },
    read(dx, dy, momentum) {
      if (!stroke || stroke.momentum && momentum === false) {
        if (momentum === true) return null;
        stroke = { x: 0, y: 0, axis: null, locked: false, momentum: false };
      }
      if (momentum === true) {
        stroke.momentum = true;
        return stroke.axis;
      }
      stroke.x += dx; stroke.y += dy;
      const horizontal = Math.abs(stroke.x), vertical = Math.abs(stroke.y);
      if (!stroke.axis && Math.hypot(horizontal, vertical) > 7) {
        stroke.axis = horizontal >= vertical ? 'x' : 'y';
      }
      if (stroke.axis === 'y' && !stroke.locked) {
        if (horizontal >= 12 && horizontal >= vertical) stroke.axis = 'x';
        else if (vertical >= 32 && vertical >= horizontal * 1.25) stroke.locked = true;
      }
      if (stroke.axis === 'x') stroke.locked = true;
      return stroke.axis;
    }
  };
}

// The platform's momentum flag separates physical dragging from release.
// Time measures velocity only; it never decides whether another swipe began.
export function createWheelSwipe() {
  let stroke;
  function release(velocity) {
    if (!stroke || stroke.released) return null;
    stroke.released = true;
    return { phase: 'settle', target: swipeTarget(
      stroke.start + stroke.value - stroke.origin, velocity, stroke.start, stroke.count
    ) };
  }
  return {
    reset() { stroke = null; },
    finish() { return release(0); },
    read(dx, momentum, time, position, intended, stride, count) {
      if (momentum === true) return release(stroke ? stroke.velocity : 0);
      if (momentum !== false) return null;
      const bound = value => Math.max(0, Math.min(count - 1, value));
      const begin = !stroke || stroke.released;
      if (begin) {
        stroke = { origin: bound(position), value: bound(position), start: bound(Math.round(intended)),
          velocity: 0, time: time - 16, count: count, released: false };
      }
      const seconds = Math.max(.001, (time - stroke.time) / 1000);
      const delta = dx / stride;
      stroke.value = Math.max(Math.max(0, stroke.origin - 1),
        Math.min(Math.min(count - 1, stroke.origin + 1), stroke.value + delta));
      stroke.velocity = stroke.velocity * .4 + delta / seconds * .6;
      stroke.time = time;
      return { phase: 'drag', value: stroke.value, begin: begin };
    }
  };
}

// A vertical pull keeps its initial direction until a quiet boundary. After
// dismissal, consume the tail while still reporting a deliberate reversal.
export function createDismissGesture() {
  let stroke;
  const idle = 180;
  return {
    reset() { stroke = null; },
    lock() { if (stroke) stroke.locked = true; },
    idle: idle,
    get locked() { return !!stroke && stroke.locked; },
    get reversing() { return !!stroke && stroke.reversing; },
    get pull() { return stroke ? Math.max(0, stroke.y * stroke.direction) : 0; },
    read(deltaY, time, dismissDistance = 128) {
      if (!deltaY) return null;
      if (!stroke || time - stroke.time >= idle) {
        stroke = { y: 0, direction: 0, locked: false, reversing: false, time: time };
      }
      stroke.time = time;
      stroke.reversing = deltaY * stroke.direction < -6;
      if (stroke.locked) return null;
      stroke.y += deltaY;
      if (!stroke.direction && Math.abs(stroke.y) > 10) stroke.direction = Math.sign(stroke.y);
      if (!stroke.direction || stroke.y * stroke.direction < dismissDistance) return null;
      stroke.locked = true;
      return 'dismiss';
    }
  };
}

// Preserve the current exposure while smoothly clearing its red tint on close.
// Normalizing by the evolving exposure prevents a return-scale animation from
// briefly increasing the tint when dismissal interrupts early development.
export function closingTintAt(initialProgress, progress, milliseconds) {
  const t = Math.max(0, Math.min(1, milliseconds / 220));
  const tint = developmentAt(progress).tint;
  const remaining = developmentAt(initialProgress).tint * (1 - t * t * (3 - 2 * t));
  return tint > 0 ? Math.min(1, remaining / tint) : 0;
}

// Shadows emerge through the background; a tint can warm only the visible image.
export function developmentAt(progress) {
  const smooth = (start, end) => {
    const t = Math.max(0, Math.min(1, (progress - start) / (end - start)));
    return t * t * (3 - 2 * t);
  };
  return {
    opacity: smooth(0, .22),
    ink: smooth(.04, .86),
    intercept: 4 * smooth(0, .92) - 3,
    tint: smooth(.06, .28) * (1 - smooth(.3, .9)),
    saturation: .15 + .85 * smooth(.5, 1)
  };
}

// Mobile prints share a pace. Account for their center-to-center drift so the
// visible gap stays constant, regardless of their heights or scroll position.
export function parallaxGap(first, second, gap) {
  const speed = first.speed;
  return (gap + speed * (first.height + second.height) * .5) / (1 - speed);
}

// Keep the gallery covered during a small pull, then reveal it progressively.
export function dismissalOpacity(distance, viewport) {
  const progress = Math.max(0, Math.min(1, (distance / viewport - .08) / .62));
  return 1 - progress * progress * (3 - 2 * progress);
}

// Measure up to the last 80ms of the active movement. An observed hold before
// a new flick is not part of its velocity; a pause after it still slows release.
// Include the release point, and start a new window on a deliberate reversal.
export function sampleVelocity(samples, x, y, time) {
  const last = samples[samples.length - 1];
  if (time - last.time > 80) {
    samples.splice(0, samples.length, { x, y, time });
    return { x: 0, y: 0 };
  }
  if (Math.hypot(x - last.x, y - last.y) > 2 && samples.length > 1) {
    // Recognize a finite still cluster, including tiny touch jitter. Its total
    // span must fit within two pixels for at least 20ms; drift cannot accumulate
    // into an arbitrarily long "hold" or repeatedly reset a slow drag.
    let firstQuiet = samples.length - 1;
    let minX = last.x, maxX = last.x, minY = last.y, maxY = last.y;
    while (firstQuiet > 0) {
      const previous = samples[firstQuiet - 1];
      const left = Math.min(minX, previous.x), right = Math.max(maxX, previous.x);
      const top = Math.min(minY, previous.y), bottom = Math.max(maxY, previous.y);
      if (Math.hypot(right - left, bottom - top) > 2) break;
      minX = left; maxX = right; minY = top; maxY = bottom;
      firstQuiet--;
    }
    if (firstQuiet < samples.length - 1 && last.time - samples[firstQuiet].time >= 20) {
      // Restart at the last observed quiet point, never an inferred start time.
      samples.splice(0, samples.length - 1);
    }
  }
  if (Math.abs(y - last.y) > 2 && (y - last.y) * (last.y - samples[0].y) < 0) samples.splice(0, samples.length - 1);
  if (time === last.time) { last.x = x; last.y = y; }
  else samples.push({ x, y, time });
  const cutoff = time - 80;
  while (samples.length > 2 && samples[1].time <= cutoff) samples.shift();
  const first = samples[0], next = samples[1] || first;
  const start = Math.max(first.time, cutoff);
  const progress = (start - first.time) / (next.time - first.time || 1);
  const seconds = Math.max(.008, (time - start) / 1000);
  return { x: (x - first.x - (next.x - first.x) * progress) / seconds,
    y: (y - first.y - (next.y - first.y) * progress) / seconds };
}

export function shouldDismissPull(distance, velocity, viewport) {
  const flick = distance >= 12 && velocity >= 450;
  const projected = distance + Math.max(0, velocity) * .2;
  const threshold = Math.max(90, Math.min(140, viewport * .14));
  return flick || distance >= 24 && velocity > -80 && projected > threshold;
}

// Retarget the existing motion in both directions. Its release velocity makes
// the arc; there is no prescribed curve or restart when the finger lifts.
export function retargetReturn(zoom, y, x, viewport) {
  zoom.target = y.target = x.target = 0;
  const speed = Math.hypot(x.velocity, y.velocity);
  const limit = viewport * 4;
  if (speed > limit) {
    x.velocity *= limit / speed;
    y.velocity *= limit / speed;
  }
}

export function transitionPlans(before, after, viewport) {
  const visible = rect => rect.bottom > -80 && rect.top < viewport + 80;
  const plans = before.map(function(first, index) {
    const last = after[index];
    const from = visible(first);
    const to = visible(last);
    const kind = from && to ? 'move' : from ? 'exit' : to ? 'enter' : 'skip';
    return { index: index, first: first, last: last, kind: kind };
  }).filter(plan => plan.kind !== 'skip');
  return plans.sort((a, b) => a.last.top - b.last.top || a.last.left - b.last.left);
}
