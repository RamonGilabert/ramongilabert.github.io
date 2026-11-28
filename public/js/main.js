import { settings, developText, arrive } from './site.js?v=45';
import { encryptCorreu } from './contact.js?v=45';

// Retain the original ROT13 contact address and subject, decoded only on click.
encryptCorreu('email');

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let cancelEntrance = function() {};
function revealLines(delay = 0) {
  cancelEntrance();
  if (reducedMotion.matches) return;
  const lines = Array.from(document.querySelectorAll('.home-line')).filter(line => line.offsetHeight);
  lines.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top || a.getBoundingClientRect().left - b.getBoundingClientRect().left);
  cancelEntrance = developText(lines, { stagger: 220, duration: 1500, delay: delay });
}
function enterHome() {
  return document.fonts.ready.then(function() {
    return arrive(settings.effect === 'page' ? revealLines : null);
  });
}
arrive.onRestore(enterHome);
enterHome();
window.addEventListener('pagehide', () => cancelEntrance());
reducedMotion.addEventListener('change', function() { if (reducedMotion.matches) cancelEntrance(); });

const page = document.querySelector('.home-page');
const guides = document.querySelector('.grid-guides');
function alignGuides() {
  const box = page.getBoundingClientRect();
  const gap = Number(getComputedStyle(page).columnGap.replace('px', ''));
  const column = (box.width - gap * 12) / 13;
  guides.style.left = box.left + 'px';
  guides.style.width = box.width + 'px';
  guides.style.setProperty('--column-width', column + 'px');
  guides.style.setProperty('--column-step', column + gap + 'px');
}
alignGuides();
new ResizeObserver(alignGuides).observe(page);
