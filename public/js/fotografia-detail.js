import { advanceSpring, swipeTarget, createDismissGesture, createWheelSwipe, createWheelDirection, closingTintAt, dismissalOpacity, sampleVelocity, shouldDismissPull, retargetReturn } from './fotografia-motion.js?v=87';
import { createExposure } from './photographic.js?v=47';
import { settings, pressFeedback } from './site.js?v=70';
import { measureLightbox, fitLightboxPhoto } from './lightbox-layout.js?v=2';
import { printPurchaseURL } from './contact.js?v=94';
import { createSpringCompositor } from './fotografia-compositor.js?v=1';
import { createModalGuard } from './fotografia-modal-guard.js?v=1';

// One spring loop owns the photograph and its presentation. Browsers without
// wheel momentum phases can fall back to their native horizontal scroller.
export function createDetail(photographs, reducedMotion, beforeOpen, ensurePhotoVisible, measurePhoto) {
  const dialog = document.querySelector('.detail');
  const stage = dialog.querySelector('.detail-stage');
  const backdrop = dialog.querySelector('.detail-background');
  const place = dialog.querySelector('.detail-place');
  const coordinates = dialog.querySelector('.detail-coordinates');
  const camera = dialog.querySelector('.detail-camera');
  const close = dialog.querySelector('.detail-close');
  const info = dialog.querySelector('.detail-info');
  const purchase = dialog.querySelector('.detail-purchase');
  const gallery = document.querySelector('.photographs');
  const status = dialog.querySelector('.detail-status');
  const announcement = document.querySelector('.announcement');
  const pageContent = [...document.body.children].filter(element => element !== dialog && !element.inert);
  const touchInput = window.matchMedia('(any-pointer: coarse)');
  const panels = new Map();
  const compositor = createSpringCompositor();
  const decoded = new Map();
  const trackpad = createDismissGesture();
  const wheelSwipe = createWheelSwipe();
  const wheelDirection = createWheelDirection();
  const track = document.createElement('div');
  track.className = 'detail-track';
  const slots = [];
  stage.append(track);
  const spring = value => ({ value: value, target: value, velocity: 0 });
  const position = spring(0), pullX = spring(0), y = spring(0), zoom = spring(1), shade = spring(1), press = spring(1);
  const fade = spring(1);
  const ink = spring(0);
  const caption = spring(0);
  const states = [position, pullX, y, zoom, shade, press, fade, ink, caption];
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  let background = 'white';
  let openingEffect = settings.effect;
  let width = 0, height = 0, stride = 0, edge = 0, imageTop = 0, imageBottom = 0;
  let frame = 0, previousTime = 0, selected = -1;
  let origin, source, opener, pointer, focusReturn;
  let closing = false, revealStarted = -1, coverStarted = -1, coverFrom = 0;
  let returning = false;
  let closingStarted = 0;
  let closeCanInterrupt = true;
  let opening = false, openVersion = 0;
  let described = -1, frozenProgress = 1;
  let exposureIndex = -1, exposureRed = 1;
  let returnedCaption = null;
  let returnPanel = null;
  let openingPanel = null;
  let wheelGuard = false, wheelPulling = false, wheelTimer = 0;
  let nativeScroll = false;
  let wheelDragging = false;
  let openingTint = null;
  let prepared = -1;
  const modalGuard = createModalGuard(dialog, stage, pageContent, () => dialog.open && !closing);

  function reset(state, value) {
    state.value = state.target = value;
    state.velocity = 0;
  }

  function frequency(state) {
    const geometry = state === zoom || state === y || state === pullX;
    if (closing && state === shade) return 16;
    if (closing && returning && geometry) return touchInput.matches ? 14 : 16;
    // Clear the grid slightly ahead of the opening photo's relaxed landing.
    if (touchInput.matches && state === shade) return zoom.target === 1 && zoom.value < 1 ? 22 : 20;
    if (touchInput.matches && geometry) return 20;
    return state === press ? 38 : state === position ? 16 : state === fade ? 20 : state === zoom ? 26 : state === y || state === pullX ? 18 :
      state === ink || state === caption ? (state.target ? 12 : 30) : 22;
  }

  function reveal() {
    coverFrom = shade.value;
    coverStarted = openingEffect === 'detail' && !reducedMotion.matches ? performance.now() : -1;
    revealStarted = coverStarted < 0 ? -1 : coverStarted + 640;
  }

  function exposureProgress(now) {
    if (closing) return frozenProgress + (returning && origin.index === exposureIndex ? (1 - frozenProgress) * (1 - zoom.value) : 0);
    return revealStarted < 0 ? 1 : clamp((now - revealStarted) / 2400, 0, 1);
  }

  function measure() {
    settleWheel();
    ({ width, height, edge, imageTop, imageBottom } = measureLightbox(dialog));
    stride = width + 24;
    // The manifest arrives after this controller is connected. Keep every snap
    // target stable once created; only nearby image contents are recycled.
    while (slots.length < photographs.length) {
      const slot = document.createElement('div');
      slot.className = 'detail-slot';
      slot.dataset.index = slots.length;
      track.append(slot);
      slots.push(slot);
    }
    track.style.width = ((photographs.length - 1) * stride + width) + 'px';
    slots.forEach(function(slot, index) {
      slot.style.left = index * stride + 'px';
      slot.style.width = width + 'px';
    });
    panels.forEach((panel, index) => fit(panel, index));
    stage.scrollTo({ left: position.value * stride, behavior: 'instant' });
  }

  function readPosition() {
    position.value = clamp(stage.scrollLeft / stride, 0, photographs.length - 1);
    position.target = Math.round(position.value);
    position.velocity = 0;
  }

  function scrollToPhoto(index) {
    stopScroll();
    position.target = clamp(Math.round(index), 0, photographs.length - 1);
    const limit = frequency(position) * Math.abs(position.target - position.value);
    position.velocity = clamp(position.velocity, -limit, limit);
    wake();
  }

  function stopScroll() {
    if (!nativeScroll) return;
    readPosition();
    nativeScroll = false;
    stage.classList.remove('is-native');
    stage.scrollTo({ left: position.value * stride, behavior: 'instant' });
  }

  stage.addEventListener('scroll', function() {
    if (!dialog.open || !nativeScroll) return;
    readPosition();
    wake();
  }, { passive: true });
  stage.addEventListener('scrollend', function() {
    if (!nativeScroll) return;
    readPosition();
    wake();
  });

  function fit(panel, index) {
    Object.assign(panel, fitLightboxPhoto(panel.print, photographs[index].ratio,
      { width, height, edge, imageTop, imageBottom }));
    panel.developing = true;
  }

  function restoreSource() {
    if (source) { source.style.visibility = ''; source.style.opacity = ''; }
    source = null;
  }

  function presentDialog() {
    // Keep one ordinary page layer. showModal() creates a viewport backdrop
    // and changes Safari's page compositing, even with an absolute dialog.
    // Stage the actual spring values before opening can trigger style/layout.
    // Otherwise the first focus/measurement can expose an opaque white cover
    // before render() resets it to transparent and starts the opening fade.
    backdrop.style.opacity = shade.value;
    track.style.opacity = fade.value;
    close.style.opacity = ink.value;
    info.style.opacity = caption.value;
    dialog.style.top = window.scrollY + 'px';
    dialog.classList.remove('is-closing');
    dialog.open = true;
    window.addEventListener('wheel', handleWheel, { capture: true, passive: false });
    dialog.setAttribute('aria-modal', 'true');
  }

  function prepareGallery(index) {
    const scroll = window.scrollY;
    const rect = ensurePhotoVisible(index, index !== origin.index);
    // Move the covered gallery before the pull reveals it. Keep this absolute
    // layer at the same viewport position while the document changes offset.
    if (window.scrollY !== scroll) dialog.style.top = window.scrollY + 'px';
    prepared = index;
    return rect;
  }

  function releaseDialog() {
    // Release input without closing/reopening or moving the visual layer
    // between the browser's top layer and the scrolling document.
    dialog.classList.add('is-closing');
    releaseWheelListener();
    dialog.setAttribute('aria-modal', 'false');
    modalGuard.release();
    restoreFocus();
  }

  function liftReturn(index) {
    clearCompositor();
    // A thumbnail can extend under Safari's toolbar. Its returning image must
    // leave the horizontal scroller to reach it while the page scrolls.
    const panel = panelAt(index);
    openingPanel = null;
    const releasePress = pressFeedback.bind(photographs[index].print, press, wake);
    returnPanel = { index, panel, releasePress, scroll: window.scrollY, lastScroll: window.scrollY };
    dialog.style.top = window.scrollY + 'px';
    dialog.append(panel.element);
    panel.element.style.transform = 'translate3d(' + ((index - position.value) * stride + pullX.value) + 'px,' + y.value + 'px,0)';
  }

  function restoreReturn() {
    if (!returnPanel) return;
    clearCompositor();
    const { index, panel } = returnPanel;
    returnPanel.releasePress();
    const travel = 1 - zoom.value;
    const offset = returnPanel.scroll - window.scrollY;
    if (offset && travel > 0) {
      // Preserve the displayed photo when reopening re-anchors the modal at
      // the current scroll position.
      origin.rect.top += offset / travel;
      origin.rect.bottom += offset / travel;
    }
    slots[index].append(panel.element);
    panel.element.style.transform = 'translate3d(' + pullX.value + 'px,' + y.value + 'px,0)';
    dialog.style.top = window.scrollY + 'px';
    returnPanel = null;
  }

  function releaseOpening() {
    if (!opener) return;
    opener.classList.remove('is-opening');
    opener.removeAttribute('aria-busy');
    opener.style.removeProperty('--opening-red');
    opener.style.removeProperty('--opening-filter');
  }

  function clearOpeningTint() {
    if (!openingTint) return;
    openingTint.animations.forEach(animation => animation.cancel());
    openingTint.layer.remove();
    openingTint = null;
  }

  function fadeOpeningTint(panel, appearance) {
    clearOpeningTint();
    if (reducedMotion.matches || openingEffect === 'detail' ||
      appearance.opacity === 0 && appearance.filter === 'none') return;
    // Keep the hover treatment inside the moving print, so it scales with it.
    const layer = document.createElement('span');
    layer.className = 'detail-tint';
    layer.setAttribute('aria-hidden', 'true');
    panel.print.append(layer);
    const timing = { duration: 450, easing: 'ease', fill: 'both' };
    const tint = { layer, animations: [
      layer.animate([{ opacity: appearance.opacity }, { opacity: 0 }], timing),
      panel.image.animate([{ filter: appearance.filter }, { filter: 'none' }], timing)
    ] };
    openingTint = tint;
    Promise.all(tint.animations.map(animation => animation.finished.catch(() => {}))).then(function() {
      if (openingTint === tint) clearOpeningTint();
    });
  }

  function restoreFocus() {
    if (focusReturn && focusReturn.isConnected) focusReturn.focus({ preventScroll: true });
  }

  function holdReturnedCaption(index) {
    const element = photographs[index].caption;
    if (returnedCaption !== element) releaseReturnedCaption();
    returnedCaption = element;
    element.style.translate = '';
    element.classList.add('is-detail-caption');
  }

  function revealReturnedCaption() {
    returnedCaption?.classList.remove('is-detail-caption');
  }

  function releaseReturnedCaption() {
    if (!returnedCaption) return;
    compositor.remove(returnedCaption);
    revealReturnedCaption();
    returnedCaption.style.translate = '';
    returnedCaption = null;
  }

  function positionReturnedCaption(panel, scale, dx, dy, offset) {
    if (!returnedCaption || !closing || !returning) return;
    // Use the same geometry as the photo. Move the text without scaling its
    // type, and land exactly at its original position in the gallery.
    const left = width * .5 + dx + pullX.value + offset - panel.width * scale * .5;
    const bottom = panel.centerY + dy + y.value + panel.width * photographs[origin.index].ratio * scale * .5;
    returnedCaption.style.translate = (left - origin.rect.left) + 'px ' + (bottom - origin.rect.bottom) + 'px';
  }

  // Reveal the actual print in the same frame that removes its modal copy.
  // The dialog's queued close event is too late for this visual handoff.
  function handoff() {
    restoreOpeningPanel();
    restoreReturn();
    releaseOpening();
    restoreSource();
    releaseReturnedCaption();
  }

  function describe(index) {
    described = index;
    const photo = photographs[index];
    place.textContent = photo.caption.querySelector('.place-name').textContent;
    coordinates.textContent = photo.caption.querySelector('.coordinates').textContent;
    camera.textContent = photo.caption.querySelector('.camera').textContent;
    purchase.href = printPurchaseURL(photo, [place.textContent, coordinates.textContent, camera.textContent]);
  }

  function select(index) {
    // A swipe can select a neighbor before the opening cover has finished.
    // Prepare it on the first opaque frame even if selection no longer changes.
    if (dialog.open && !closing && shade.value > .999 && prepared !== index) prepareGallery(index);
    if (index !== selected) {
      restoreSource();
      releaseReturnedCaption();
      selected = index;
      const photo = photographs[index];
      status.textContent = (index + 1) + ' of ' + photographs.length + '. ' + photo.image.alt;
      if (dialog.open && !closing) {
        window.dispatchEvent(new CustomEvent('photochange', { detail: { index: index } }));
      }
    }
    const panel = panels.get(index);
    if (!source && !closing && panel && panel.image.complete && panel.image.naturalWidth &&
      (openingEffect !== 'detail' || shade.value > .999 && fade.value > .999)) {
      source = photographs[index].print;
      source.style.visibility = 'hidden';
      holdReturnedCaption(index);
      releaseOpening();
    }
  }

  function load(index, refresh = false) {
    let cached = decoded.get(index);
    if (!cached || refresh) {
      const image = cached?.image || new Image();
      const photo = photographs[index];
      if (!cached) {
        // Reuse a successful JPEG fallback when the thumbnail needed it.
        const usingJPEG = photo.image.getAttribute('src') === photo.fallbackSrc;
        image.src = usingJPEG ? photo.fallbackSrc : photo.src;
      }
      const entry = { image, promise: null };
      entry.promise = image.decode().then(() => image).catch(() => {
        // A newer tap owns this node now; an older failure must not change
        // its source or evict the replacement readiness check.
        if (decoded.get(index) !== entry) return null;
        const usingJPEG = image.getAttribute('src') === photo.fallbackSrc;
        image.src = usingJPEG ? photo.src : photo.fallbackSrc;
        return image.decode().then(() => image);
      }).catch(() => {
        // A later tap can start a fresh request after a connection failure.
        if (decoded.get(index) === entry) decoded.delete(index);
        return null;
      });
      cached = entry;
    }
    // Keep the five most recently used images warm after a completed close too.
    // Reuse their nodes and requests, but refresh decode readiness on opening:
    // a detached image's old resolved promise cannot guarantee its next paint.
    decoded.delete(index);
    decoded.set(index, cached);
    while (decoded.size > 5) decoded.delete(decoded.keys().next().value);
    return cached.promise;
  }

  function panelAt(index) {
    if (panels.has(index)) return panels.get(index);
    const photo = photographs[index];
    const element = document.createElement('div');
    const print = document.createElement('div');
    load(index).then(wake);
    const image = decoded.get(index).image;
    element.className = 'detail-panel';
    print.className = 'detail-print';
    image.className = 'detail-image';
    image.alt = photo.image.alt;
    image.draggable = false;
    image.decoding = 'async';
    print.append(image);
    element.append(print);
    slots[index].append(element);
    const panel = { element: element, print: print, image: image };
    fit(panel, index);
    panels.set(index, panel);
    return panel;
  }

  function restoreOpeningPanel() {
    if (!openingPanel) return;
    clearCompositor();
    slots[openingPanel.index].append(openingPanel.panel.element);
    openingPanel = null;
  }

  function clearCompositor() {
    compositor.clear();
  }

  function syncCompositor(now) {
    // Native scrolling owns horizontal travel. Direct gestures remain tied
    // to their input samples; only predictable spring tails are accelerated.
    if (reducedMotion.matches || pointer || nativeScroll || wheelDragging || wheelPulling ||
        revealStarted >= 0 || coverStarted >= 0 || Math.abs(position.value - position.target) > .001) {
      clearCompositor();
      return;
    }
    const index = Math.round(position.value);
    const panel = panels.get(index);
    if (!panel || index !== origin.index) { clearCompositor(); return; }
    // DOMRect coordinates are prototype accessors in browsers, not enumerable
    // own properties. Copy them explicitly for the sampled projection.
    const { left, top, bottom, width: originWidth, height: originHeight } = origin.rect;
    const rect = { left, top, bottom, width: originWidth, height: originHeight };
    const ratio = photographs[index].ratio;
    const extent = touchInput.matches ? Math.max(width, height) : height;
    const shrink = touchInput.matches ? .42 : .24;
    const offset = returnPanel?.panel === panel || openingPanel?.panel === panel ? (index - position.value) * stride : 0;
    const key = [index, rect.left, rect.top, rect.bottom, rect.width, rect.height, ratio, width, panel.width, panel.centerY,
      extent, shrink, offset, closing, returning];
    const specification = state => ({ state, frequency: frequency(state),
      damping: touchInput.matches && (state === zoom || closing && returning && (state === y || state === pullX)) ? (closing ? .84 : .81) : 1,
      min: state === y && !(closing && returning) ? 0 : -Infinity });
    const geometry = ([z, p, vertical]) => {
      const travel = 1 - z.value;
      const scale = (1 + (rect.width / panel.width - 1) * travel) * p.value *
        (1 - shrink * clamp(vertical.value / extent, 0, 1));
      const dx = (rect.left + rect.width * .5 - width * .5) * travel;
      const dy = (rect.top + rect.height * .5 - panel.centerY) * travel;
      return { scale, dx, dy };
    };
    compositor.update(panel.print, key, [zoom, press, y].map(specification), snapshot => {
      const { scale, dx, dy } = geometry(snapshot);
      return { transform: 'translate3d(' + dx + 'px,' + dy + 'px,0) scale(' + scale + ')' };
    }, now);
    compositor.update(panel.element, key, [pullX, y].map(specification), ([horizontal, vertical]) =>
      ({ transform: 'translate3d(' + (offset + horizontal.value) + 'px,' + vertical.value + 'px,0)' }), now);
    if (closing && returning) {
      // Text follows the same intermediate compositor frames as the photo.
      // Leave its existing reveal timing alone and translate without scaling.
      if (returnedCaption) compositor.update(returnedCaption, key, [zoom, press, y, pullX].map(specification), snapshot => {
        const { scale, dx, dy } = geometry(snapshot);
        const [, , vertical, horizontal] = snapshot;
        const captionLeft = width * .5 + dx + horizontal.value + offset - panel.width * scale * .5;
        const captionBottom = panel.centerY + dy + vertical.value + panel.width * ratio * scale * .5;
        return { translate: (captionLeft - rect.left) + 'px ' + (captionBottom - rect.bottom) + 'px' };
      }, now);
      compositor.update(info, key, [pullX, y, caption].map(specification), ([horizontal, vertical, text]) =>
        ({ transform: 'translate3d(' + horizontal.value + 'px,' + vertical.value + 'px,0)', opacity: text.value }), now);
    } else {
      if (returnedCaption) compositor.remove(returnedCaption);
      compositor.remove(info);
    }
  }

  function syncMotion() {
    // Sample the same spring at the input timestamp before taking ownership
    // away from the compositor, preserving the displayed pose and velocity.
    if (!compositor.size) { clearCompositor(); return; }
    cancelAnimationFrame(frame);
    frame = 0;
    tick(performance.now());
    clearCompositor();
  }

  function render(now) {
    if (returnPanel && returnPanel.lastScroll !== window.scrollY) {
      // The absolute return layer scrolls with the document. Retarget only its
      // extra parallax drift so it still lands on the moving thumbnail.
      const rect = photographs[origin.index].image.getBoundingClientRect();
      const offset = window.scrollY - returnPanel.scroll;
      origin.rect = { left: rect.left, top: rect.top + offset, width: rect.width,
        height: rect.height, bottom: rect.bottom + offset };
      returnPanel.lastScroll = window.scrollY;
    }
    if (!nativeScroll) stage.scrollLeft = position.value * stride;
    const current = clamp(Math.round(position.value), 0, photographs.length - 1);
    // Keep a small window of nearby panels for horizontal browsing.
    const first = Math.max(0, current - 2);
    const last = Math.min(photographs.length - 1, current + 2);
    for (const [index, panel] of panels) {
      if (index < first || index > last) { panel.exposure?.remove(); panel.element.remove(); panels.delete(index); decoded.delete(index); }
    }
    const browsing = pointer?.axis === 'x' || wheelDragging || nativeScroll || Math.abs(position.value - position.target) > .001;
    const pulling = closing && returning || pointer?.axis === 'y' || pullX.value !== 0 && !browsing;
    const showNeighbors = !pulling && (browsing || Math.abs(position.value - current) > .001);
    // The opening bitmap must not depend on the newly shown scroller's async
    // scrollLeft commit. Keep it in page coordinates until the opening lands
    // or a real horizontal gesture needs the carousel.
    if (openingPanel && (showNeighbors || closing || zoom.value === 1 && zoom.velocity === 0)) restoreOpeningPanel();
    const openingCover = !closing && !showNeighbors && shade.value < .999 && current === origin.index;
    const progress = exposureProgress(now);
    const red = settings.red ? exposureRed * (closing ? closingTintAt(frozenProgress, progress, now - closingStarted) : 1) : 0;
    const pullExtent = touchInput.matches ? Math.max(width, height) : height;
    const pullScale = 1 - (touchInput.matches ? .42 : .24) * clamp(y.value / pullExtent, 0, 1);
    for (let index = first; index <= last; index++) {
      // Only the selected bitmap is needed while the grid fades out. A swipe
      // can populate its neighbors immediately, even before the fade finishes.
      if (openingCover && index !== current && !panels.has(index)) continue;
      const panel = panelAt(index);
      const travel = index === origin.index ? 1 - zoom.value : 0;
      const scale = (1 + (origin.rect.width / panel.width - 1) * travel) * press.value * pullScale;
      const dx = (origin.rect.left + origin.rect.width * .5 - width * .5) * travel;
      const dy = (origin.rect.top + origin.rect.height * .5 - panel.centerY) * travel;
      const offset = returnPanel?.panel === panel || openingPanel?.panel === panel ? (index - position.value) * stride : 0;
      panel.element.style.visibility = index === current || showNeighbors ? '' : 'hidden';
      panel.element.style.transform = 'translate3d(' + (offset + pullX.value) + 'px,' + y.value + 'px,0)';
      if (panel.active !== (index === current)) {
        panel.active = index === current;
        panel.element.setAttribute('aria-hidden', String(!panel.active));
      }
      panel.print.style.transform = 'translate3d(' + dx + 'px,' + dy + 'px,0) scale(' + scale + ')';
      if (index === origin.index) positionReturnedCaption(panel, scale, dx, dy, offset);
      const developing = progress < 1 && index === exposureIndex;
      if (developing || panel.developing) {
        if (developing && !panel.exposure) panel.exposure = createExposure(false, panel.image);
        panel.image.style.opacity = developing ? panel.exposure.update(progress, red) : 1;
        panel.image.style.filter = developing ? panel.exposure.filter : 'none';
        if (!developing) { panel.exposure?.remove(); panel.exposure = null; }
        panel.developing = developing;
      }
    }
    backdrop.style.opacity = shade.value;
    dialog.style.opacity = 1;
    track.style.opacity = fade.value;
    close.style.opacity = ink.value;
    info.style.opacity = caption.value;
    info.inert = caption.value < .5 || caption.target === 0;
    info.style.transform = pointer?.axis === 'y' || closing && returning || !browsing && (y.value !== 0 || pullX.value !== 0) ?
      'translate3d(' + pullX.value + 'px,' + y.value + 'px,0)' : '';
    if (progress === 1) revealStarted = -1;
    // Hand off only after the replacement has its geometry and visibility in
    // this same render, including a reused image on the second opening.
    if (!closing) select(current);
    syncCompositor(now);
  }

  function tick(now) {
    frame = 0;
    // An input sampled during this rendering opportunity can be newer than
    // its queued rAF timestamp. Never move the shared spring clock backward.
    now = Math.max(now, previousTime);
    // Exact spring integration stays aligned with the compositor's wall clock
    // even when the main thread misses a frame.
    const seconds = Math.max(0, (now - previousTime) / 1000);
    previousTime = now;
    let moving = false;
    const developed = position.target !== exposureIndex || (openingEffect === 'detail' ? exposureProgress(now) > .72 : zoom.value > .94);
    const arrived = (!pointer || !pointer.axis) && !wheelDragging && Number.isInteger(position.target) && Math.abs(position.value - position.target) < .06;
    if (!closing && Number.isInteger(position.target) && described !== position.target && caption.value < .01) {
      reset(caption, 0);
      describe(position.target);
    }
    const pullExtent = touchInput.matches ? Math.max(width, height) : height;
    ink.target = !closing && developed ? clamp(1 - y.value / (pullExtent * .22), 0, 1) : 0;
    caption.target = arrived && described === position.target ? ink.target : 0;
    if (coverStarted >= 0) {
      const t = clamp((now - coverStarted) / 500, 0, 1);
      reset(shade, coverFrom + (1 - coverFrom) * t * t * (3 - 2 * t));
      if (t === 1) coverStarted = -1;
    }
    for (const state of states) {
      if (state === position && (nativeScroll || pointer)) continue;
      if (pointer && pointer.axis === 'y' && (state === pullX || state === y || state === shade)) continue;
      if (state === shade && coverStarted >= 0) continue;
      if (reducedMotion.matches) reset(state, state.target);
      else {
        // Share the opening's gentle damping; its cover has a small head start.
        const rebound = touchInput.matches && (state === zoom || !closing && state === shade ||
          closing && returning && (state === y || state === pullX));
        moving = advanceSpring(state, seconds, frequency(state), rebound ? (closing ? .84 : .81) : 1) || moving;
      }
    }
    if (y.value < 0 && !(closing && returning)) { y.value = 0; y.velocity = 0; }
    if (shade.value < 0 || shade.value > 1) { shade.value = clamp(shade.value, 0, 1); shade.velocity = 0; }
    // Bring the following title in during the final glide, not at release.
    // Keep this in the spring loop so a fresh opening cancels it immediately.
    if (closing && now - closingStarted >= 220 && (!returning || Math.abs(zoom.value) < .08)) revealReturnedCaption();
    // Pixel displacements should not keep an invisible return alive for a
    // second. Snap only below a quarter pixel and at negligible velocity.
    if (closing && returning && Math.abs(zoom.value) < .001 && Math.abs(zoom.velocity) < .02 &&
      Math.abs(y.value) < .25 && Math.abs(y.velocity) < 3 && Math.abs(pullX.value) < .25 && Math.abs(pullX.velocity) < 3) {
      reset(zoom, 0); reset(y, 0); reset(pullX, 0);
    }
    render(now);
    if (closing && shade.value < .003 && (returning ? zoom.value === 0 && y.value === 0 && pullX.value === 0 && Math.abs(position.value - position.target) < .001 : fade.value < .002)) {
      dialog.close();
      finishClose();
      return;
    }
    if (moving || revealStarted >= 0 || coverStarted >= 0 || closing) frame = requestAnimationFrame(tick);
  }

  function wake() {
    if (!frame && dialog.open && !opening) {
      if (!compositor.size) previousTime = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  async function open(index, options = {}) {
    let interrupting = dialog.open && closing;
    if (index < 0 || index >= photographs.length || dialog.open && !interrupting) return;
    if (interrupting && index === selected && !opening && resumeClosing(true)) return;
    syncMotion();
    clearCompositor();
    interrupting = dialog.open && closing;
    if (opening || interrupting) releaseOpening();
    opening = true;
    prepared = -1;
    const version = ++openVersion;
    if (interrupting) {
      // Hold the current frame while the tapped image decodes. Reuse the modal
      // and backdrop so switching never waits for the old closing animation.
      cancelAnimationFrame(frame); frame = 0;
      clearOpeningTint();
    }
    beforeOpen();
    opener = photographs[index].print;
    const keyboard = options.keyboard ?? (!options.reveal && document.activeElement === opener && opener.matches(':focus-visible'));
    focusReturn = keyboard ? opener : gallery;
    const appearance = { opacity: Number(getComputedStyle(opener, '::after').opacity),
      filter: getComputedStyle(photographs[index].image).filter };
    opener.style.setProperty('--opening-red', appearance.opacity);
    opener.style.setProperty('--opening-filter', appearance.filter);
    opener.classList.add('is-opening');
    opener.setAttribute('aria-busy', 'true');
    const image = await load(index, true);
    if (version !== openVersion) return;
    opening = false;
    opener.removeAttribute('aria-busy');
    if (!image) { releaseOpening(); if (interrupting) wake(); return; }
    if (interrupting) handoff();
    openingEffect = options.reveal ? 'detail' : settings.effect;
    exposureIndex = index;
    exposureRed = 1;
    const pressed = pressFeedback.take(opener);
    origin = { index: index, rect: measurePhoto(index) };
    reset(position, index); reset(pullX, 0); reset(y, 0); reset(press, reducedMotion.matches ? 1 : pressed.value);
    press.velocity = reducedMotion.matches ? 0 : pressed.velocity;
    press.target = 1;
    reset(fade, 1); reset(ink, 0); reset(caption, 0);
    reset(zoom, openingEffect !== 'detail' && !reducedMotion.matches ? 0 : 1);
    if (!interrupting || reducedMotion.matches) reset(shade, reducedMotion.matches ? 1 : 0);
    zoom.target = shade.target = 1;
    closing = false;
    stage.classList.remove('is-native');
    returning = false;
    wheelPulling = false;
    wheelDragging = false;
    wheelSwipe.reset();
    nativeScroll = false;
    if (!wheelGuard) trackpad.reset();
    reveal();
    dialog.dataset.background = background;
    presentDialog();
    describe(index);
    measure();
    if (openingEffect !== 'detail' && !reducedMotion.matches) {
      const panel = panelAt(index);
      openingPanel = { index, panel };
      dialog.append(panel.element);
    }
    previousTime = performance.now();
    render(previousTime);
    fadeOpeningTint(panels.get(index), appearance);
    // Focus may flush layout. Move it only after the first visible frame is
    // fully prepared; isolation also blocks background input immediately.
    modalGuard.isolate();
    wake();
  }

  function navigate(direction) {
    if (!dialog.open || closing && !resumeClosing()) return;
    syncMotion();
    if (pointer) endGesture(performance.now(), true);
    settleWheel();
    fade.target = 1;
    scrollToPhoto(position.target + direction);
    zoom.target = shade.target = press.target = 1;
    pullX.target = y.target = 0;
    coverStarted = -1;
    wake();
  }

  function resumeClosing(freshInput = false) {
    if (!closing) return true;
    if (!closeCanInterrupt && !freshInput) return false;
    syncMotion();
    if (!dialog.open) return false;
    if (opening) { opening = false; openVersion++; releaseOpening(); }
    const now = performance.now();
    const progress = exposureProgress(now);
    exposureRed *= closingTintAt(frozenProgress, progress, now - closingStarted);
    if (revealStarted >= 0) revealStarted = progress < 1 ? now - progress * 2400 : -1;
    // The visible return already owns this press value and velocity. Taking
    // the binding keeps that spring here instead of handing it to the gallery.
    if (returnPanel) pressFeedback.take(photographs[returnPanel.index].print);
    restoreReturn();
    presentDialog();
    closing = returning = false;
    coverStarted = -1;
    position.target = clamp(Math.round(position.value), 0, photographs.length - 1);
    select(position.target);
    holdReturnedCaption(position.target);
    zoom.target = shade.target = press.target = fade.target = 1;
    pullX.target = y.target = 0;
    modalGuard.isolate();
    wake();
    return true;
  }

  function dismiss(interruptible = true) {
    syncMotion();
    if (opening) {
      opening = false;
      openVersion++;
      releaseOpening();
      if (!dialog.open) {
        window.dispatchEvent(new CustomEvent('photochange', { detail: { index: null } }));
        return;
      }
    }
    if (!dialog.open) return;
    if (closing) {
      if (interruptible === false) closeCanInterrupt = false;
      wake();
      return;
    }
    const gesture = pointer;
    pointer = null;
    wheelDragging = false;
    wheelSwipe.reset();
    if (gesture && stage.hasPointerCapture(gesture.id)) stage.releasePointerCapture(gesture.id);
    stopScroll();
    const index = clamp(Math.round(position.value), 0, photographs.length - 1);
    select(index);
    closing = true;
    closeCanInterrupt = interruptible !== false;
    closingStarted = performance.now();
    shade.target = 0;
    wheelPulling = false;
    trackpad.lock();
    frozenProgress = revealStarted < 0 ? 1 : clamp((performance.now() - revealStarted) / 2400, 0, 1);
    ink.target = 0;
    caption.target = 0;
    coverStarted = -1;
    releaseOpening();
    const rect = prepareGallery(index);
    if (focusReturn !== gallery) focusReturn = photographs[index].print;
    returning = settings.effect !== 'detail' && rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.left < width && rect.bottom > 0 && rect.top < height;
    holdReturnedCaption(index);
    if (returning) {
      // Carry the displayed carousel offset and velocity into this photo's
      // return. The carousel index must not cross into a neighbor mid-close.
      pullX.value += (index - position.value) * stride;
      pullX.velocity -= position.velocity * stride;
      reset(position, index);
      // Adjacent photos are full size even if the original is still opening.
      if (origin.index !== index) reset(zoom, 1);
      origin = { index: index, rect: rect };
      restoreSource();
      opener = source = photographs[index].print;
      source.style.visibility = 'hidden';
      retargetReturn(zoom, y, pullX, touchInput.matches ? Math.max(width, height) : height);
      press.target = fade.target = 1;
      liftReturn(index);
    } else {
      scrollToPhoto(index);
      restoreSource();
      pullX.target = 0;
      y.target = y.value > 0 ? Math.min(height * .6, y.value + Math.max(0, y.velocity) * .18) : 0;
      zoom.target = press.target = 1;
      fade.target = 0;
    }
    if (source) {
      source.style.visibility = '';
      source.style.opacity = '0';
    }
    releaseDialog();
    wake();
  }

  function beginGesture(x, pointY, time, id, type, intended) {
    fade.target = 1;
    pointer = { id: id, type: type, x: x, y: pointY, lastX: x, lastY: pointY,
      time: time, position: position.value, offsetX: pullX.value, offset: y.value, shade: shade.value,
      samples: [{ x, y: pointY, time }],
      start: clamp(Math.round(intended), 0, photographs.length - 1), axis: null, axisLocked: false };
    position.target = position.value;
    position.velocity = 0;
    pullX.target = y.target = 0;
    shade.target = 1;
    zoom.target = 1;
    press.target = 1;
    wake();
  }

  function moveGesture(x, pointY, time) {
    const dx = x - pointer.x, dy = pointY - pointer.y;
    const velocity = sampleVelocity(pointer.samples, x, pointY, time);
    const previousAxis = pointer.axis;
    const horizontal = Math.abs(dx), vertical = Math.abs(dy);
    if (!pointer.axis && Math.hypot(dx, dy) > 7) {
      pointer.axis = horizontal >= vertical ? 'x' : 'y';
    }
    // Small vertical thumb movement must not capture a sideways flick. Follow
    // the pull immediately, but lock it only after a clear vertical movement.
    if (pointer.axis === 'y' && !pointer.axisLocked) {
      if (horizontal >= 12 && horizontal >= vertical) pointer.axis = 'x';
      else if (vertical >= 32 && vertical >= horizontal * 1.25) pointer.axisLocked = true;
    }
    if (pointer.axis === 'x') pointer.axisLocked = true;
    if (pointer.axis && pointer.axis !== previousAxis) {
      coverStarted = -1;
      if (pointer.axis === 'y') {
        stopScroll();
        // The finger owns this frame now, including a half-open photograph.
        // Letting the opening spring continue can move it against the pull.
        reset(zoom, zoom.value);
        pointer.offsetX = pullX.value; pointer.offset = y.value; pointer.shade = shade.value;
      } else if (previousAxis === 'y') {
        // The carousel now carries the finger's horizontal displacement.
        // Preserve the visible position and ease the small vertical offset out.
        reset(pullX, pointer.offsetX); pullX.target = 0;
        y.target = y.velocity = 0;
        zoom.target = shade.target = 1;
      }
    }
    const seconds = Math.max(.008, (time - pointer.time) / 1000);
    if (pointer.axis === 'x') {
      const proposed = pointer.position - dx / stride;
      position.value = clamp(proposed, Math.max(0, pointer.position - 1), Math.min(photographs.length - 1, pointer.position + 1));
      position.velocity = position.velocity * .4 - (x - pointer.lastX) / stride / seconds * .6;
    } else if (pointer.axis === 'y') {
      pullX.value = pointer.offsetX + dx;
      pullX.velocity = velocity.x;
      y.value = Math.max(0, pointer.offset + dy);
      y.velocity = velocity.y;
      const previousShade = shade.value;
      // Use the same physical pull distance in portrait and landscape.
      // The short landscape height must not amplify the gallery reveal.
      // These measured dimensions stay fixed through browser-toolbar motion.
      const extent = touchInput.matches ? Math.max(width, height) : height;
      shade.value = pointer.shade * dismissalOpacity(y.value - pointer.offset, extent);
      shade.velocity = (shade.value - previousShade) / seconds;
    }
    pointer.lastX = x; pointer.lastY = pointY; pointer.time = time;
    wake();
  }

  function endGesture(time, cancelled = false, x = pointer?.lastX, pointY = pointer?.lastY) {
    if (!pointer) return;
    const lastMove = pointer.time;
    if (!cancelled && (pointer.axis === 'y' || x !== pointer.lastX || pointY !== pointer.lastY)) moveGesture(x, pointY, time);
    const gesture = pointer;
    pointer = null;
    if (stage.hasPointerCapture(gesture.id)) stage.releasePointerCapture(gesture.id);
    if (time - lastMove > 100 || cancelled) position.velocity = pullX.velocity = y.velocity = shade.velocity = 0;
    press.target = zoom.target = shade.target = 1;
    const backgroundTap = !gesture.axis && gesture.background;
    const pulledDown = gesture.axis === 'y' && shouldDismissPull(y.value, y.velocity,
      touchInput.matches ? Math.max(width, height) : height);
    if (!cancelled && (backgroundTap || pulledDown)) {
      dismiss(!backgroundTap);
    } else {
      if (gesture.axis === 'x') {
        const dragged = gesture.start + position.value - gesture.position;
        scrollToPhoto(swipeTarget(dragged, position.velocity, gesture.start, photographs.length));
      } else {
        scrollToPhoto(Math.round(position.value));
      }
      pullX.target = y.target = 0;
    }
    for (const state of closing && returning ? [shade] : [pullX, y, shade]) {
      const limit = frequency(state) * Math.abs(state.target - state.value);
      state.velocity = clamp(state.velocity, -limit, limit);
    }
    wake();
  }

  // Cancel native panning as well as handling the pointer. Safari can otherwise
  // scroll the page behind a modal with no vertical scroll range of its own.
  // This listener belongs only to the dialog and stops blocking at dismissal.
  dialog.addEventListener('touchmove', function(event) {
    if (dialog.open && !closing && event.cancelable) event.preventDefault();
  }, { passive: false });

  function gesturePoint(event) {
    const screen = pointer.screen;
    if (!screen) return { x: event.clientX, y: event.clientY };
    // Preparing the gallery and moving Safari's bars can shift client coords.
    // Follow the finger on the screen, in the viewport captured at touch-down.
    return { x: pointer.x + (event.screenX - screen.x) / screen.scale,
      y: pointer.y + (event.screenY - screen.y) / screen.scale };
  }

  stage.addEventListener('pointerdown', function(event) {
    if (event.target.closest('.detail-ui') || !event.isPrimary || event.button !== 0 || !dialog.open || closing) return;
    syncMotion();
    const point = { x: event.clientX, y: event.clientY };
    const screen = event.pointerType === 'touch' && Number.isFinite(event.screenX) && Number.isFinite(event.screenY) ?
      { x: event.screenX, y: event.screenY, scale: window.visualViewport?.scale || 1 } : null;
    if (pointer) endGesture(event.timeStamp, true);
    settleWheel();
    trackpad.reset();
    const intended = position.target;
    event.preventDefault();
    stopScroll();
    prepareGallery(clamp(Math.round(position.value), 0, photographs.length - 1));
    const print = panels.get(selected).print.getBoundingClientRect();
    const outside = point.x < print.left || point.x > print.right || point.y < print.top || point.y > print.bottom;
    beginGesture(point.x, point.y, event.timeStamp, event.pointerId, event.pointerType, intended);
    pointer.screen = screen;
    pointer.background = outside;
    stage.setPointerCapture(event.pointerId);
  });
  stage.addEventListener('pointermove', function(event) {
    if (!pointer || pointer.id !== event.pointerId) return;
    const point = gesturePoint(event);
    moveGesture(point.x, point.y, event.timeStamp);
  });
  stage.addEventListener('pointerup', function(event) {
    if (!pointer || pointer.id !== event.pointerId) return;
    const point = gesturePoint(event);
    endGesture(event.timeStamp, false, point.x, point.y);
  });
  stage.addEventListener('pointercancel', function(event) {
    if (pointer && pointer.id === event.pointerId) endGesture(event.timeStamp, true);
  });
  stage.addEventListener('lostpointercapture', function(event) {
    if (pointer && pointer.id === event.pointerId) endGesture(event.timeStamp, true);
  });

  function settleVerticalWheel() {
    if (dialog.open && !closing && !pointer && wheelPulling) {
      scrollToPhoto(Math.round(position.value));
      y.target = 0;
      shade.target = zoom.target = press.target = 1;
      wake();
    }
    wheelPulling = false;
  }

  function settleWheel() {
    wheelSwipe.reset();
    wheelDirection.reset();
    wheelDragging = false;
    settleVerticalWheel();
  }

  function releaseWheelListener() {
    // A wheel dismissal retains its own momentum tail, even after the layer closes.
    if (!wheelGuard && (closing || !dialog.open)) window.removeEventListener('wheel', handleWheel, true);
  }

  function finishWheel() {
    clearTimeout(wheelTimer);
    wheelTimer = 0;
    const landing = wheelSwipe.finish();
    if (landing && dialog.open && !closing && !pointer) scrollToPhoto(landing.target);
    settleWheel();
    wheelGuard = false;
    releaseWheelListener();
    trackpad.reset();
  }

  // Keep consuming the same stroke after close; its momentum belongs to the
  // detail, never to the gallery underneath. Release only when input is quiet.
  function handleWheel(event) {
    if (document.querySelector('.shortcuts[open]')) return;
    if (event.ctrlKey || !dialog.open && !wheelGuard) return;
    if (closing && (!wheelGuard || event.momentum === false)) { finishWheel(); return; }
    // A new finger movement belongs to the page once detail has closed. Only
    // the old inertial tail remains owned by the dismissed photograph.
    if (!dialog.open && event.momentum === false) { finishWheel(); return; }
    syncMotion();
    wheelGuard = true;
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(finishWheel, trackpad.idle);
    const unitX = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? width : 1;
    const unitY = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1;
    const direction = wheelDirection.read(event.deltaX * unitX, event.deltaY * unitY, event.momentum);
    if (!direction) { event.preventDefault(); return; }
    // A sideways stroke keeps its axis through release and OS momentum.
    // A fresh physical phase can choose another axis without waiting to settle.
    if (dialog.open && direction === 'x') {
      if (closing && !resumeClosing()) { event.preventDefault(); return; }
      if (pointer) endGesture(event.timeStamp, true);
      const intended = position.target;
      settleVerticalWheel();
      trackpad.reset();
      if (typeof event.momentum === 'boolean') {
        event.preventDefault();
        event.stopPropagation();
        const movement = wheelSwipe.read(event.deltaX * unitX, event.momentum, event.timeStamp,
          stage.scrollLeft / stride, intended, stride, photographs.length);
        if (movement?.phase === 'drag') {
          if (movement.begin) stopScroll();
          wheelDragging = true;
          position.target = movement.value;
        } else if (movement?.phase === 'settle') {
          wheelDragging = false;
          scrollToPhoto(movement.target);
        }
        coverStarted = -1;
        zoom.target = shade.target = press.target = 1;
        y.target = 0;
        wake();
        return;
      }
      if (!nativeScroll) {
        nativeScroll = true;
        readPosition();
        stage.classList.add('is-native');
      }
      // Keep a sideways gesture's perpendicular tail out of native page scroll.
      if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) event.preventDefault();
      coverStarted = -1;
      zoom.target = shade.target = press.target = 1;
      y.target = 0;
      wake();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const action = trackpad.read(event.deltaY * unitY, event.timeStamp, clamp(height * .18, 110, 180));
    if (!dialog.open) { trackpad.lock(); return; }
    if (closing) {
      if (!(trackpad.reversing || !trackpad.locked) || !resumeClosing()) { trackpad.lock(); return; }
      if (trackpad.reversing) { trackpad.lock(); return; }
    }
    if (trackpad.locked && action !== 'dismiss') return;
    if (pointer) endGesture(event.timeStamp, true);
    wheelSwipe.reset();
    wheelDragging = false;
    if (trackpad.pull) {
      if (!wheelPulling) stopScroll();
      wheelPulling = true;
      coverStarted = -1;
      y.target = Math.min(trackpad.pull, height * .5);
      shade.target = clamp(1 - y.target / (height * .8), 0, 1);
      press.target = zoom.target = 1;
      wake();
    }
    if (action === 'dismiss') dismiss();
  }
  close.addEventListener('click', () => dismiss(false));
  dialog.addEventListener('cancel', function(event) { event.preventDefault(); dismiss(false); });
  function finishClose() {
    // Finish in the closing frame. The native close event arrives later and
    // must not clear a fresh tap, including one still waiting for its image.
    if (dialog.open || opening || selected < 0) return;
    releaseWheelListener();
    dialog.removeAttribute('aria-modal');
    modalGuard.release();
    cancelAnimationFrame(frame); frame = 0;
    clearCompositor();
    clearOpeningTint();
    handoff();
    pointer = null; closing = false; selected = described = -1;
    dialog.classList.remove('is-closing');
    stage.classList.remove('is-native');
    nativeScroll = false;
    if (!wheelGuard) trackpad.reset();
    panels.forEach(function(panel) { panel.exposure?.remove(); panel.element.remove(); });
    panels.clear();
    if (dialog.contains(document.activeElement)) restoreFocus();
    window.dispatchEvent(new CustomEvent('photochange', { detail: { index: null } }));
  }
  dialog.addEventListener('close', finishClose);

  document.addEventListener('keydown', function(event) {
    if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing ||
      event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    const key = event.key.toLowerCase();
    if (key === 'escape' && (opening || dialog.open && !closing)) {
      event.preventDefault();
      dismiss(false);
      return;
    }
    // Keep keyboard focus on the available controls in the active lightbox
    // without promoting the dialog into Safari's viewport-sized top layer.
    if (key === 'tab' && dialog.open && !closing) {
      event.preventDefault();
      const controls = info.inert ? [close] : [close, purchase];
      const current = controls.indexOf(document.activeElement);
      const next = current < 0 ? (event.shiftKey ? controls.length - 1 : 0) :
        (current + (event.shiftKey ? -1 : 1) + controls.length) % controls.length;
      controls[next].focus({ preventScroll: true });
      return;
    }
    // The dialog handles touch and wheel input. Stop keyboard page scrolling
    // here too, without turning the whole gallery into a viewport-sized clip.
    if (dialog.open && !closing && ['arrowup', 'arrowdown', 'pageup', 'pagedown', 'home', 'end', ' '].includes(key) &&
      !(key === ' ' && event.target.closest('button, [role="button"]'))) {
      event.preventDefault();
      return;
    }
    if (key === 'b' && !event.repeat) {
      event.preventDefault();
      background = background === 'black' ? 'white' : 'black';
      dialog.dataset.background = background;
      announcement.textContent = background + ' detail background';
    }
    if (key === 'r') wake();
    if (dialog.open && (key === 'arrowleft' || key === 'arrowright')) {
      event.preventDefault();
      if (!event.repeat) navigate(key === 'arrowleft' ? -1 : 1);
    }
  });
  window.addEventListener('resize', function() {
    // Safari's bars can resize the viewport during the pull itself. Preserve
    // the measured image frame until a genuine width/orientation change.
    if (!dialog.open || dialog.clientWidth === width &&
        (closing || pointer || touchInput.matches || width <= 700)) return;
    syncMotion();
    clearCompositor();
    measure();
    if (!closing) reset(zoom, 1);
    wake();
  }, { passive: true });
  window.addEventListener('blur', function() {
    if (pointer) endGesture(performance.now(), true);
    finishWheel();
  });
  reducedMotion.addEventListener('change', function() {
    clearCompositor();
    if (reducedMotion.matches) { clearOpeningTint(); coverStarted = revealStarted = -1; if (!closing) shade.target = 1; }
    wake();
  });
  window.addEventListener('pagehide', function() { clearOpeningTint(); clearCompositor(); });

  return { open: open, close: () => dismiss(false), preload: load, get isOpen() { return dialog.open || opening; } };
}
