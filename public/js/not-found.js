import { measureLightbox, fitLightboxPhoto } from './lightbox-layout.js?v=1';
import { develop } from './photographic.js?v=45';

const view = document.querySelector('.detail');
const print = view.querySelector('.detail-print');
const image = view.querySelector('.detail-image');
const info = view.querySelector('.detail-info');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let ratio = 1;
let stopReveal;
let textReveal;

function layout() {
  fitLightboxPhoto(print, ratio, measureLightbox(view));
}

async function showPhoto() {
  try {
    const response = await fetch('/fotografia/photos.json');
    if (!response.ok) throw new Error('The photo collection is unavailable.');
    const photos = await response.json();
    const photo = photos[Math.floor(Math.random() * photos.length)];
    ratio = photo.height / photo.width;
    image.alt = photo.alt;
    image.src = new URL(photo.src, new URL('/fotografia/', location.origin)).href;
    await Promise.all([image.decode(), document.fonts.ready]);
    layout();
    if (!reducedMotion.matches) {
      stopReveal = develop([image], { duration: 2400, delay: 640 });
      textReveal = info.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 500, delay: 2368, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards'
      });
    }
  } catch (error) {
    image.hidden = true;
    console.warn(error);
  } finally {
    document.body.classList.remove('is-loading');
  }
}

window.addEventListener('resize', layout, { passive: true });
window.addEventListener('pagehide', () => { stopReveal?.(); textReveal?.cancel(); });
reducedMotion.addEventListener('change', () => {
  if (reducedMotion.matches) { stopReveal?.(); textReveal?.cancel(); }
});
showPhoto();
