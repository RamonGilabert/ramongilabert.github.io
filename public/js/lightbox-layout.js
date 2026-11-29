// Photograph frame for the gallery lightbox.
export function measureLightbox(view) {
  const width = view.clientWidth;
  const height = view.clientHeight;
  const top = view.getBoundingClientRect().top;
  const edge = width <= 700 ? 24 : Math.min(88, Math.max(24, width * .046));
  const imageTop = view.querySelector('.detail-close').getBoundingClientRect().bottom - top + 24;
  const imageBottom = Math.max(imageTop + 48, view.querySelector('.detail-info').getBoundingClientRect().top - top - 24);
  return { width, height, edge, imageTop, imageBottom };
}

export function fitLightboxPhoto(print, ratio, frame) {
  const width = Math.min(frame.width - frame.edge * 2, (frame.imageBottom - frame.imageTop) / ratio);
  const height = width * ratio;
  const centerY = (frame.imageTop + frame.imageBottom) * .5;
  print.style.cssText = 'width:' + width + 'px;height:' + height + 'px;left:' + (frame.width - width) * .5 + 'px;top:' + (centerY - height * .5) + 'px';
  return { width, centerY };
}
