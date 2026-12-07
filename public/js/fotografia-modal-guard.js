// Contain modal input without changing inherited styles on the painted gallery.
// In particular, toggling inert would restyle every scroll-driven photograph.
export function createModalGuard(dialog, stage, pageContent, isActive) {
  const document = dialog.ownerDocument;
  const blockedEvents = ['pointerdown', 'pointerup', 'click', 'auxclick', 'contextmenu', 'selectstart', 'dragstart', 'touchmove'];
  const capture = { capture: true, passive: false };
  let saved = null;

  function outside(event) {
    return isActive() && !dialog.contains(event.target);
  }

  function block(event) {
    if (!outside(event)) return;
    if (event.cancelable) event.preventDefault();
    event.stopImmediatePropagation();
  }

  function containFocus(event) {
    if (!outside(event)) return;
    event.stopImmediatePropagation();
    stage.focus({ preventScroll: true });
  }

  return {
    isolate() {
      // Move focus before hiding its former ancestor from assistive technology.
      if (!dialog.contains(document.activeElement)) stage.focus({ preventScroll: true });
      if (saved) return;
      saved = new Map(pageContent.map(element => [element, element.getAttribute('aria-hidden')]));
      for (const element of saved.keys()) element.setAttribute('aria-hidden', 'true');
      for (const type of blockedEvents) document.addEventListener(type, block, capture);
      document.addEventListener('focusin', containFocus, true);
    },
    release() {
      if (!saved) return;
      // Remove the nonpassive touch listener immediately, before the gallery
      // is revealed or another native scroll gesture can begin.
      for (const type of blockedEvents) document.removeEventListener(type, block, true);
      document.removeEventListener('focusin', containFocus, true);
      for (const [element, value] of saved) {
        if (value === null) element.removeAttribute('aria-hidden');
        else element.setAttribute('aria-hidden', value);
      }
      saved = null;
    }
  };
}
