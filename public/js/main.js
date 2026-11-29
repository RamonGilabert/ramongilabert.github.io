import './text-entry.js?v=2';
import { encryptCorreu } from './contact.js?v=45';

// Retain the original ROT13 contact address and subject, decoded only on click.
encryptCorreu('email');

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
