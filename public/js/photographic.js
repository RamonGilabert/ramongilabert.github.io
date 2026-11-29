import { developmentAt } from './fotografia-motion.js?v=45';
import { createPhotoExposure } from './photographic-webgl.js?v=47';

// The same exposure curve for a photograph, or a grain mask for flat ink.
let nextExposure = 0;
export function createExposure(text = false, image = null) {
  if (image) {
    const exposure = createPhotoExposure(image);
    if (exposure) return exposure;
  }
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(namespace, 'svg');
  const id = 'exposure-' + ++nextExposure;
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('exposure-filter');
  svg.innerHTML = `<defs><filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
    ${text ? '<feTurbulence type="fractalNoise" baseFrequency=".7" numOctaves="1" seed="7" />' : ''}
    <feColorMatrix ${text ? '' : 'in="SourceGraphic"'} type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${text ? '-.025 -.08 -.015' : '-.2126 -.7152 -.0722'} 0 1" />
    <feComponentTransfer result="emulsion"><feFuncA type="linear" slope="3" intercept="-3" /></feComponentTransfer>
    <feComposite in="SourceGraphic" in2="emulsion" operator="in" />
    <feColorMatrix class="exposure-color" type="saturate" values=".15" />
    <feComponentTransfer><feFuncR type="linear" slope="1" intercept="0" /><feFuncG type="linear" slope="1" /><feFuncB type="linear" slope="1" /></feComponentTransfer>
  </filter></defs>`;
  document.body.append(svg);
  const alpha = svg.querySelector('feFuncA');
  const color = svg.querySelector('.exposure-color');
  const red = svg.querySelector('feFuncR');
  const green = svg.querySelector('feFuncG');
  const blue = svg.querySelector('feFuncB');
  return {
    filter: 'url(#' + id + ')',
    update(progress, redEnabled) {
      const state = developmentAt(progress);
      const tint = Number(redEnabled) * state.tint * (text ? .25 : 1);
      alpha.setAttribute('intercept', text ? 0 : state.intercept);
      if (text) alpha.setAttribute('slope', state.ink);
      color.setAttribute('values', state.saturation);
      red.setAttribute('intercept', .16 * tint);
      green.setAttribute('slope', 1 - .78 * tint);
      blue.setAttribute('slope', 1 - .9 * tint);
      return text ? 1 : state.opacity;
    },
    remove() { svg.remove(); }
  };
}

export function develop(elements, { text = false, red = () => false, duration = 2400, stagger = 200, delay = 160 } = {}) {
  let frame = 0;
  const prints = elements.map(function(element, index) {
    const exposure = createExposure(text, text ? null : element);
    const original = { filter: element.style.filter, opacity: element.style.opacity };
    element.classList.add('is-developing');
    element.style.filter = exposure.filter;
    element.style.opacity = 0;
    return { element, exposure, original, delay: index * stagger, done: false };
  });
  const start = performance.now() + delay;
  function restore(print) {
    if (print.done) return;
    print.done = true;
    print.element.style.filter = print.original.filter;
    print.element.style.opacity = print.original.opacity;
    print.element.classList.remove('is-developing');
    print.exposure.remove();
  }
  function tick(now) {
    let running = false;
    prints.forEach(function(print) {
      if (print.done) return;
      const progress = Math.max(0, Math.min(1, (now - start - print.delay) / duration));
      if (progress === 1) restore(print);
      else {
        print.element.style.opacity = print.exposure.update(progress, red());
        running = true;
      }
    });
    frame = running ? requestAnimationFrame(tick) : 0;
  }
  frame = requestAnimationFrame(tick);
  return function() { cancelAnimationFrame(frame); prints.forEach(restore); };
}
