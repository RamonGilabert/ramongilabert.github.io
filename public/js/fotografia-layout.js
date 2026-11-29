// A small difference between neighbouring prints gives the mobile gallery depth.
export const mobileSpeeds = [.18, .26, .20, .24];

// The two prints move together through the viewport. Reserve their relative
// travel, not the sum of two extremes that never happen at the same time.
export function followingTop(first, second, gap, viewport) {
  const a = first.speed, b = second.speed;
  function at(bottom) {
    const scroll = first.y + (first.height * (1 - a / 2) + a * viewport / 2 - bottom) / (1 - a);
    return scroll + (bottom + gap - b * viewport / 2 + b * second.height / 2) / (1 - b);
  }
  return Math.max(at(0), at(viewport));
}

// Match the existing clamped drift exactly, using a browser-owned scroll timeline.
export function parallaxRange(photo, roomTop, viewport) {
  const center = roomTop + photo.y + (photo.height - viewport) / 2;
  const travel = photo.range / photo.speed;
  return { start: center - travel, end: center + travel };
}
