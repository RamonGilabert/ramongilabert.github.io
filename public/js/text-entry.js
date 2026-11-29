import { settings, developText, arrive } from './site.js?v=70';

// The homepage and not-found page use the same line-by-line entrance.
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let cancelEntrance = function() {};
function revealLines(delay = 0) {
  cancelEntrance();
  if (reducedMotion.matches) return;
  const lines = Array.from(document.querySelectorAll('.home-line')).filter(line => line.offsetHeight);
  lines.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top || a.getBoundingClientRect().left - b.getBoundingClientRect().left);
  cancelEntrance = developText(lines, { stagger: 220, duration: 1500, delay: delay });
}
function enterText() {
  return document.fonts.ready.then(function() {
    return arrive(settings.effect === 'page' ? revealLines : null);
  });
}
arrive.onRestore(enterText);
enterText();
window.addEventListener('pagehide', () => cancelEntrance());
reducedMotion.addEventListener('change', function() { if (reducedMotion.matches) cancelEntrance(); });
