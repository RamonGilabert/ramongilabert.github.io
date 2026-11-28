// Hide arrival content before the first paint.
(function() {
  const root = document.documentElement;
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) root.classList.add('is-entering');
  // Both fresh documents and BFCache restores reveal their actual elements.
  // A captured viewport would hide the selected stagger or development effect.
  function skipSnapshot(event) { event.viewTransition?.skipTransition(); }
  window.addEventListener('pageswap', skipSnapshot);
  window.addEventListener('pagereveal', skipSnapshot);
})();
