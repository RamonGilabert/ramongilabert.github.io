// Animate real page elements. No captured text, shared-element resizing or clones.
export function createPageTransitions(settings, reducedMotion) {
  const root = document.documentElement;
  const animations = new Set();
  let leaving = false;
  let entranceVersion = 0;
  let restoreEntrance;

  function elements() {
    return Array.from(document.querySelectorAll('.home-line, .intro-line, .photograph, .locations, .grid-guides, .message')).filter(function(element) {
      const rect = element.getBoundingClientRect();
      return rect.height && rect.width && rect.bottom > 0 && rect.top < innerHeight && getComputedStyle(element).visibility !== 'hidden';
    }).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top || a.getBoundingClientRect().left - b.getBoundingClientRect().left);
  }

  function animate(element, frames, options, retain = false) {
    const animation = element.animate(frames, { ...options, fill: 'both' });
    animations.add(animation);
    return animation.finished.catch(function() {}).then(function() {
      if (!retain) { animation.cancel(); animations.delete(animation); }
    });
  }

  function fade(parts, incoming, delay = 0, last = null) {
    let photoIndex = 0;
    let finish = 0;
    return Promise.all(parts.map(function(element, index) {
      const photo = element.classList.contains('photograph');
      const opacity = incoming ? 0 : getComputedStyle(element).opacity;
      for (const animation of element.getAnimations()) {
        if (animations.has(animation)) { animation.cancel(); animations.delete(animation); }
      }
      const duration = incoming ? 640 : photo ? 650 : 480;
      let stagger = incoming && photo ?
        140 + Math.min(photoIndex++ * 180, 720) : Math.min(index * (incoming ? 70 : 55), incoming ? 280 : 220);
      // Photos take longer to fade. Keep the tapped label visible last even
      // when its shorter text animation overlaps those longer departures.
      if (element === last) stagger = Math.max(stagger, finish + 55 - duration);
      finish = Math.max(finish, stagger + duration);
      return animate(element, [{ opacity: opacity }, { opacity: incoming ? 1 : 0 }], {
        duration: duration,
        delay: delay + stagger,
        easing: !incoming && photo ? 'cubic-bezier(.4, 0, .2, 1)' : 'cubic-bezier(.22, 1, .36, 1)'
      }, !incoming);
    }));
  }

  async function arrive(reveal, beforeReveal) {
    if (leaving) return;
    const version = ++entranceVersion;
    const parts = elements();
    if (beforeReveal) {
      if (!reducedMotion.matches) parts.forEach(element => animate(element, [{ opacity: 0 }, { opacity: 0 }], { duration: 1 }, true));
      root.classList.remove('is-entering', 'is-arriving');
      await beforeReveal();
      if (version !== entranceVersion) return;
      if (!reducedMotion.matches) await fade(parts, true, 640);
      return;
    }
    let entrance;
    if (!reducedMotion.matches) {
      if (reveal) reveal(0);
      else entrance = fade(parts, true);
    }
    root.classList.remove('is-entering', 'is-arriving');
    await entrance;
  }

  document.addEventListener('click', async function(event) {
    const link = event.target.closest('a[data-page-link]');
    if (!link || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target || reducedMotion.matches) return;
    event.preventDefault();
    if (leaving) return;
    leaving = true;
    const version = ++entranceVersion;
    root.classList.add('is-leaving');
    const parts = elements();
    const selected = parts.find(element => element.contains(link));
    if (selected) {
      const origin = link.getBoundingClientRect();
      const x = origin.left + origin.width / 2, y = origin.top + origin.height / 2;
      const distance = new Map(parts.map(function(element) {
        const rect = element.getBoundingClientRect();
        return [element, Math.hypot(rect.left + rect.width / 2 - x, rect.top + rect.height / 2 - y)];
      }));
      // Converge on the link, including links nested inside an intro line.
      parts.sort((a, b) => a === b ? 0 : a === selected ? 1 : b === selected ? -1 : distance.get(b) - distance.get(a));
    }
    await fade(parts, false, 0, selected);
    if (version !== entranceVersion || !leaving) return;
    location.assign(link.href);
  });

  window.addEventListener('pageshow', function(event) {
    if (!event.persisted) return;
    entranceVersion++;
    if (!reducedMotion.matches) root.classList.add('is-entering');
    animations.forEach(animation => animation.cancel()); animations.clear();
    leaving = false;
    root.classList.remove('is-leaving', 'is-arriving');
    // Other pageshow listeners restore session preferences before this runs.
    // Replay the page's preparation as well as its fade or development effect.
    queueMicrotask(function() {
      if (restoreEntrance) restoreEntrance();
      else arrive();
    });
  });
  arrive.onRestore = function(callback) { restoreEntrance = callback; };
  return arrive;
}
