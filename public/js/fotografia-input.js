// A touch tap finishes on finger-up. Its later compatibility click must not
// compete with the lightbox's closing frame or open the same photo twice.
// Mouse, keyboard and assistive activation keep the native link click.
export function connectPhotoInput(room, photographs, detail) {
  const indices = new Map(photographs.map((photo, index) => [photo.print, index]));
  let touch = null;
  let galleryWasInertOnPress = false;
  let nativePan = false;
  let lastPanScroll = -Infinity;
  const reportsScrollEnd = 'onscrollend' in window;

  function resetPan() {
    nativePan = false;
    lastPanScroll = -Infinity;
  }

  // Pointer cancellation hands a touch pan to the browser. Only subsequent
  // page scrolling counts; restoring gallery history also emits scroll events.
  window.addEventListener('pointercancel', function(event) {
    if (event.isPrimary && event.pointerType === 'touch') nativePan = true;
  }, { passive: true });
  window.addEventListener('scrollend', resetPan, { passive: true });
  window.addEventListener('pointerdown', resetPan, { passive: true });
  // Safari may deliver a compatibility click after the dialog disappears.
  // Remember who owned the press, even when its release targets a grid link.
  room.ownerDocument.addEventListener('pointerdown', function(event) {
    if (event.isPrimary) galleryWasInertOnPress = Boolean(room.closest('[inert]'));
  }, { capture: true, passive: true });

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
    if (room.closest('[inert]')) { event.stopPropagation(); return; }
    const index = indices.get(print);
    if (event.pointerType !== 'touch') { detail.preload(index); return; }
    if (Number.isFinite(lastPanScroll) && (reportsScrollEnd || event.timeStamp - lastPanScroll < 100)) {
      // This touch brakes the page. Keep native panning, skip the document's
      // press spring, and consume only this touch's eventual activation.
      touch = { id: event.pointerId, print, cancelled: true };
      resetPan();
      event.stopPropagation();
      return;
    }
    // A swipe can begin on any print. Let the confirmed tap request its detail image.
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
    if (touch?.id === event.pointerId && !touch.cancelled && moved(event)) cancel();
  }, { passive: true });

  room.addEventListener('pointerup', function(event) {
    if (!touch || touch.id !== event.pointerId || touch.completed) return;
    touch.completed = true;
    if (!touch.cancelled && !moved(event) && !room.closest('[inert]')) detail.open(touch.index, { keyboard: false });
  }, { passive: true });

  for (const type of ['pointercancel', 'lostpointercapture']) room.addEventListener(type, function(event) {
    if (touch?.id === event.pointerId && !touch.completed) cancel();
  }, { passive: true });
  room.addEventListener('contextmenu', cancel);
  window.addEventListener('scroll', function(event) {
    if (nativePan) lastPanScroll = event.timeStamp;
    // An old repositioning event can arrive after a fresh finger-down.
    if (touch && (window.scrollX !== touch.scrollX || window.scrollY !== touch.scrollY)) cancel();
  }, { passive: true });
  window.addEventListener('blur', cancel);
  window.addEventListener('pagehide', function() { cancel(); resetPan(); });

  room.addEventListener('click', function(event) {
    const print = event.target.closest('.print');
    if (!indices.has(print)) return;
    if (room.closest('[inert]') || (event.detail !== 0 && galleryWasInertOnPress)) {
      event.preventDefault();
      return;
    }
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (event.detail !== 0 && touch?.print === print &&
        (event.pointerId === undefined || event.pointerId === touch.id)) return;
    detail.open(indices.get(print), { keyboard: event.detail === 0 });
  });
}
