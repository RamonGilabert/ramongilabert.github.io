// A touch tap finishes on finger-up. Its later compatibility click must not
// compete with the lightbox's closing frame or open the same photo twice.
// Mouse, keyboard and assistive activation keep the native link click.
export function connectPhotoInput(room, photographs, detail) {
  const indices = new Map(photographs.map((photo, index) => [photo.print, index]));
  let touch = null;

  function cancel() {
    if (touch) touch.cancelled = true;
  }

  function moved(event) {
    const x = touch.screen ? event.screenX : event.clientX;
    const y = touch.screen ? event.screenY : event.clientY;
    return Math.hypot(x - touch.x, y - touch.y) / touch.scale > 8;
  }

  room.addEventListener('pointerdown', function(event) {
    if (!event.isPrimary) { cancel(); return; }
    touch = null;
    const print = event.target.closest('.print');
    if (event.button !== 0 || !indices.has(print)) return;
    const index = indices.get(print);
    detail.preload(index);
    if (event.pointerType !== 'touch') return;
    const screen = Number.isFinite(event.screenX) && Number.isFinite(event.screenY);
    touch = { id: event.pointerId, print, index, screen,
      x: screen ? event.screenX : event.clientX, y: screen ? event.screenY : event.clientY,
      scale: screen ? window.visualViewport?.scale || 1 : 1,
      scrollX: window.scrollX, scrollY: window.scrollY,
      cancelled: false, completed: false };
    // Keep the target stable if the return finishes while the finger is down.
    // Native scrolling and pinch zoom can still cancel this pointer normally.
    print.setPointerCapture(event.pointerId);
  }, { passive: true });

  room.addEventListener('pointermove', function(event) {
    if (touch?.id === event.pointerId && moved(event)) cancel();
  }, { passive: true });

  room.addEventListener('pointerup', function(event) {
    if (!touch || touch.id !== event.pointerId || touch.completed) return;
    touch.completed = true;
    if (moved(event)) cancel();
    if (!touch.cancelled) detail.open(touch.index, { keyboard: false });
  }, { passive: true });

  for (const type of ['pointercancel', 'lostpointercapture']) room.addEventListener(type, function(event) {
    if (touch?.id === event.pointerId && !touch.completed) cancel();
  }, { passive: true });
  room.addEventListener('contextmenu', cancel);
  window.addEventListener('scroll', function() {
    // An old repositioning event can arrive after a fresh finger-down.
    if (touch && (window.scrollX !== touch.scrollX || window.scrollY !== touch.scrollY)) cancel();
  }, { passive: true });
  window.addEventListener('blur', cancel);
  window.addEventListener('pagehide', cancel);

  room.addEventListener('click', function(event) {
    const print = event.target.closest('.print');
    if (!indices.has(print) || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (event.detail !== 0 && touch?.print === print &&
        (event.pointerId === undefined || event.pointerId === touch.id)) return;
    detail.open(indices.get(print), { keyboard: event.detail === 0 });
  });
}
