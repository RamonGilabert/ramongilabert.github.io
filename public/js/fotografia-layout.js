// A small difference between neighbouring prints gives the mobile gallery depth.
export const mobileSpeeds = [.18, .26, .20, .24];

// The two prints move together through the viewport. Reserve their relative
// travel, not the sum of two extremes that never happen at the same time.
export function followingTop(first, second, gap, viewport, roomTop = 0) {
  const a = first.upward ? -first.speed : first.speed;
  const b = second.upward ? -second.speed : second.speed;
  const firstOffset = a * (first.upward ? Math.min(roomTop + first.y, viewport + 200) : (viewport - first.height) / 2);
  const secondOffset = b * (second.upward ? viewport + 200 : (viewport - second.height) / 2);
  function at(bottom) {
    const scroll = first.y + (first.height + firstOffset - bottom) / (1 - a);
    const top = scroll + (bottom + gap - secondOffset) / (1 - b);
    // Prints already on screen at load start drifting at scroll zero.
    return second.upward ? Math.min(top, (1 - b) * (scroll + roomTop) + bottom + gap - roomTop) : top;
  }
  return Math.max(at(0), at(viewport));
}

// Start and stop outside the viewport, with identical native and fallback motion.
export function parallaxRange(photo, roomTop, viewport) {
  if (photo.upward) {
    const start = Math.max(0, roomTop + photo.y - viewport - 200);
    return { start, end: start + photo.range / photo.speed, from: 0, to: -photo.range };
  }
  const center = roomTop + photo.y + (photo.height - viewport) / 2;
  const travel = photo.range / photo.speed;
  return { start: center - travel, end: center + travel, from: -photo.range, to: photo.range };
}
