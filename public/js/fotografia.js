// Fotografia — a thirteen-column room and a shortest-column contact sheet.
// Native scrolling. No animation dependencies. All geometry is cached on layout.
import { connectPhotoSharing } from './fotografia-sharing.js?v=91';
import { settle, transitionPlans } from './fotografia-motion.js?v=49';
import { createDetail } from './fotografia-detail.js?v=102';
import { createThumbnailLoader } from './fotografia-images.js?v=92';
import { connectPhotoInput } from './fotografia-input.js?v=98';
import { develop } from './photographic.js?v=47';
import { settings, developText, arrive } from './site.js?v=70';
import { connectPhotoLinks } from './fotografia-links.js?v=69';
import { followingTop, parallaxRange, mobileSpeeds } from './fotografia-layout.js?v=76';

(function() {
  'use strict';

  // MARK: - State

  const room = document.querySelector('.photographs');
  const rail = document.querySelector('.locations');
  const gridButton = document.querySelector('.grid-toggle');
  const legendButton = document.querySelector('.legend-toggle');
  const layoutButton = document.querySelector('.layout-toggle');
  const guides = document.querySelector('.grid-guides');
  const announcement = document.querySelector('.announcement');
  const message = document.querySelector('.message');
  const introduction = document.querySelector('.introduction');
  const introductionCopy = introduction.textContent.trim();
  const homeReturn = document.querySelector('.home-return');
  let introductionMeasure = '';
  let introductionSpeed = 0, introductionEnd = 0, introductionDrift = 0;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const touchInput = window.matchMedia('(any-pointer: coarse)');
  const scrollTimeline = CSS.supports('animation-timeline: scroll(root block)') && CSS.supports('animation-range: 0px 1px');
  const photographs = [];
  const detail = createDetail(photographs, reducedMotion, interruptMotion, ensurePhotoVisible, measurePhoto);
  const places = [];
  const columns = [0, 6, 3, 8, 1, 6, 0, 5, 8, 2, 7, 1, 9, 6];
  const mobileLayouts = [
    { name: 'Single', divisions: 13, gap: 12, space: 40, spans: [13], columns: [0], captions: true },
    { name: 'Varied', divisions: 13, gap: 12, space: 52, spans: [11, 9, 10, 8, 12, 9, 11, 8], columns: [0, 4, 1, 5, 0, 3, 2, 0], captions: true },
    { name: 'Scattered', divisions: 17, gap: 8, space: 28, spans: [10, 8, 11, 9, 12, 8, 10, 9], columns: [0, 9, 3, 8, 1, 5, 7, 2], captions: true },
    { name: 'Small', divisions: 17, gap: 8, space: 40, spans: [8, 7, 9, 7, 10, 8, 7, 9], columns: [0, 10, 4, 8, 1, 6, 2, 8], captions: false },
    { name: 'List', divisions: 13, gap: 12, space: 24, spans: [13], columns: [0], captions: false, list: true }
  ];
  // Each vertical band keeps a constant pace: 84%, 68%, 94%, and 76%.
  const columnSpeeds = [.16, .32, .06, .24];

  let grid = false;
  let legend = 3;
  let mobileLayout = 1;
  let frame = 0;
  let roomTop = 0;
  let viewport = window.innerHeight;
  let activePlace = -1;
  let rearranging = false;
  let transition = 0;
  let animations = [];
  let roomWidth = 0;
  let cancelDevelopment = function() {};
  let entranceVersion = 0;
  let hoveredPlace = -1;
  let pointerInRail = false;
  let railTop = 0;
  let railStep = 10;

  if (!reducedMotion.matches && settings.effect === 'page') document.documentElement.classList.add('is-loading');

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  function seed(text) {
    let value = 0;
    for (let i = 0; i < text.length; i++) value = (Math.imul(value, 31) + text.charCodeAt(i)) | 0;
    return (value >>> 0) / 4294967296;
  }

  // MARK: - Prints and their real metadata

  function prepare(photos) {
    const fragment = document.createDocumentFragment();
    const grouped = new Map();
    const loadThumbnail = createThumbnailLoader();

    photos.forEach(function(photo) {
      const location = photo.group || photo.city || photo.country || photo.location || 'Elsewhere';
      if (!grouped.has(location)) grouped.set(location, []);
      grouped.get(location).push(photo);
    });

    grouped.forEach(function(photos, location) {
      const place = { name: location, index: photographs.length, button: document.createElement('button') };
      place.button.type = 'button';
      place.button.className = 'location';
      place.button.dataset.place = places.length;
      place.button.setAttribute('aria-label', 'Go to ' + location);
      const label = document.createElement('span');
      label.textContent = location;
      place.button.append(label);
      place.button.addEventListener('click', function() {
        const photo = photographs[place.index];
        stopAnimations();
        window.scrollTo({ top: scrollFor(photo, viewport * .15 + photo.height * .5), behavior: reducedMotion.matches ? 'instant' : 'smooth' });
        announcement.textContent = location;
      });
      rail.append(place.button);
      places.push(place);

      photos.forEach(function(photo) {
        const figure = document.createElement('figure');
        const print = document.createElement('a');
        const image = document.createElement('img');
        const caption = document.createElement('figcaption');
        const location = document.createElement('span');
        const coordinate = document.createElement('span');
        const placeName = document.createElement('span');
        const camera = document.createElement('span');
        const index = photographs.length;

        figure.className = 'photograph';
        figure.id = 'photo-' + photo.id;
        print.className = 'print';
        print.href = '/fotografia/' + photo.number;
        print.setAttribute('aria-haspopup', 'dialog');
        print.setAttribute('aria-controls', 'photo-detail');
        image.width = photo.width;
        image.height = photo.height;
        image.draggable = false;
        image.alt = photo.alt || ('Photograph by Ramon Gilabert' + (photo.location ? ', ' + photo.location : ''));
        image.loading = index < 2 ? 'eager' : 'lazy';
        image.decoding = 'async';
        if (index === 1) image.fetchPriority = 'high';
        image.sizes = '(max-width: 700px) 80vw, 34vw';
        const fallbackSrc = '/fotografia/share/' + encodeURIComponent(photo.id) + '.jpg';
        image.style.aspectRatio = photo.width + ' / ' + photo.height;
        loadThumbnail(image, photo, fallbackSrc, figure);
        const coordinates = Number.isFinite(photo.latitude) && Number.isFinite(photo.longitude);
        const approximate = photo.coordinateAccuracy !== 'exact';
        location.className = 'caption-location';
        coordinate.className = 'coordinates';
        coordinate.textContent = coordinates ? photo.latitude + ', ' + photo.longitude : '—';
        placeName.className = 'place-name';
        placeName.textContent = photo.city ? [photo.city, photo.country === 'United States' ? photo.state : photo.country].filter(Boolean).join(', ') : photo.location;
        location.append(placeName, coordinate);
        location.title = coordinates ? (approximate ? 'Approximate location' : 'Recorded coordinates') + (photo.location ? ' · ' + photo.location : '') : 'Location not yet recorded';
        camera.className = 'camera';
        // Lens model apertures are not verified capture settings.
        const lens = (photo.lens || '').replace(/\s+f\/[\d.]+/gi, '');
        camera.textContent = [photo.camera, lens].filter(Boolean).join(', ');
        caption.append(location, camera);
        print.append(image);
        figure.append(print, caption);
        fragment.append(figure);

        photographs.push({ id: photo.id, src: photo.src, fallbackSrc, number: photo.number, location: photo.location || photo.city || photo.country,
          latitude: photo.latitude, longitude: photo.longitude, lens: photo.lens, element: figure, print: print, image: image, caption: caption, ratio: photo.height / photo.width,
          random: seed(photo.id), x: 0, y: 0, width: 0, height: 0, drift: 0, speed: 0, range: 0 });
      });
    });

    photographs.forEach(watchThumbnail);
    room.append(fragment);
    connectPhotoInput(room, photographs, detail);
    layout();
    room.setAttribute('aria-busy', 'false');
    message.textContent = '';

    const resize = new ResizeObserver(function() {
      if (Math.abs(room.clientWidth - roomWidth) > 1) {
        stopAnimations();
        layout();
      }
    });
    resize.observe(room);
  }

  // MARK: - Layout math (only on resize or a change of view)

  // Keep balanced, responsive wrapping, then give each visual line its own fade.
  function wrapIntroduction() {
    const measure = introduction.clientWidth + '/' + getComputedStyle(introduction).fontSize + '/' + document.fonts.status;
    if (measure === introductionMeasure) return;
    introductionMeasure = measure;
    const text = document.createTextNode(introductionCopy);
    introduction.replaceChildren(text);
    homeReturn.remove();
    const range = document.createRange();
    const lines = [];
    let offset = 0;
    introductionCopy.match(/\S+\s*/g).forEach(function(word) {
      range.setStart(text, offset);
      range.setEnd(text, offset + word.trimEnd().length);
      const top = range.getBoundingClientRect().top;
      const last = lines[lines.length - 1];
      if (last && Math.abs(last.top - top) < 1) last.text += word;
      else lines.push({ top: top, text: word });
      offset += word.length;
    });
    lines.push({ text: '', credit: true });
    introduction.replaceChildren(...lines.map(function(line) {
      const span = document.createElement('span');
      span.className = 'intro-line';
      span.textContent = line.text;
      if (line.credit) span.append(homeReturn);
      return span;
    }));
  }
  wrapIntroduction();

  function layout() {
    wrapIntroduction();
    roomWidth = room.clientWidth;
    const bounds = room.getBoundingClientRect();
    roomTop = bounds.top + window.scrollY;
    viewport = window.innerHeight;
    const mobile = window.innerWidth <= 700;
    const mode = mobileLayouts[mobileLayout];
    const list = mobile && mode.list;
    // Keep the whole lockup together, drifting a little faster than the first print.
    introductionSpeed = !grid && !list && !reducedMotion.matches && (mobile || touchInput.matches) ? .10 : 0;
    introductionEnd = (introduction.offsetTop + introduction.offsetHeight + 200) / (1 + introductionSpeed);
    introduction.style.setProperty('--photo-to', -introductionEnd * introductionSpeed + 'px');
    introduction.style.setProperty('--scroll-end', introductionEnd + 'px');
    introduction.classList.toggle('scroll-parallax', scrollTimeline && introductionSpeed > 0);
    paintIntroduction(window.scrollY);
    const divisions = mobile ? mode.divisions : 13;
    const gap = mobile ? (grid ? 12 : mode.gap) : clamp(window.innerWidth * .0145, 12, 28);
    document.body.classList.toggle('is-captionless', mobile && !mode.captions);
    const unit = (roomWidth - gap * (divisions - 1)) / divisions;
    const count = mobile ? 2 : (roomWidth < 1000 ? 3 : 4);
    const guideWidth = grid ? (roomWidth - gap * (count - 1)) / count : unit;
    guides.style.left = bounds.left + 'px';
    guides.style.width = roomWidth + 'px';
    guides.style.setProperty('--column-width', guideWidth + 'px');
    guides.style.setProperty('--column-step', (guideWidth + gap) + 'px');
    const heights = Array(grid ? count : 13).fill(0);
    const air = mobile ? mode.space : clamp(roomWidth * .07, 64, 120);
    const extraSpan = 1.5 * (1 - clamp((window.innerWidth - 700) / 500, 0, 1));
    let cursor = 0;

    // Write all widths together, then measure captions in one read pass. This
    // handles the larger type and wrapping without layout reads while scrolling.
    photographs.forEach(function(photo, index) {
      const span = mobile ? mode.spans[index % mode.spans.length] :
        Math.min(6, (photo.random < .10 && photo.ratio < 1 ? 5 : 4) + extraSpan);
      let column = mobile ? mode.columns[index % mode.columns.length] :
        Math.min(columns[index % columns.length], 13 - span);
      if (!mobile && !grid && index) {
        const previous = photographs[index - 1];
        if (index === 1) column = Math.max(column, Math.min(13 - span, previous.column + previous.span + 2));
        // Nearby prints leave two empty columns when the room allows it.
        const right = previous.column + previous.span;
        const left = previous.column - span;
        if (column >= right && column < right + 2 && right + 2 + span <= 13) column = right + 2;
        else if (column <= left && column > left - 2 && left >= 2) column = left - 2;
      }
      photo.column = column;
      photo.span = span;
      photo.width = grid ? (roomWidth - gap * (count - 1)) / count : unit * span + gap * (span - 1);
      photo.upward = mobile || touchInput.matches;
      photo.speed = grid || list || reducedMotion.matches ? 0 :
        photo.upward ? mobileSpeeds[index % mobileSpeeds.length] : columnSpeeds[Math.min(3, Math.floor(column / 3))];
      photo.element.style.width = photo.width + 'px';
      photo.image.sizes = Math.ceil(photo.width) + 'px';
    });
    photographs.forEach(function(photo) {
      photo.height = photo.width * photo.ratio + (grid ? 0 : photo.caption.offsetHeight);
      // Clamp only after the entire print is 200px beyond the viewport.
      photo.range = photo.upward ?
        (viewport + photo.height + 400) * photo.speed / (1 + photo.speed) :
        ((viewport + photo.height) * .5 + 200) * photo.speed / (1 - photo.speed);
    });

    photographs.forEach(function(photo, index) {
      let column = photo.column;
      const span = photo.span;
      let y;
      if (grid) {
        column = heights.indexOf(Math.min.apply(null, heights));
        photo.x = column * (photo.width + gap);
        y = heights[column];
      } else if (mobile) {
        photo.x = column * (unit + gap);
        y = cursor;
      } else {
        photo.x = column * (unit + gap);
        y = cursor;
        if (index === 0) y = roomWidth * .12;
        if (index === 1) y = 0;
        // Protect close neighbours across adjacent columns as well as overlaps.
        const clearance = clamp(roomWidth * .11, 112, 180);
        for (let i = 0; i < index && index > 1; i++) {
          const previous = photographs[i];
          const horizontal = Math.max(photo.x - previous.x - previous.width, previous.x - photo.x - photo.width);
          if (horizontal < clearance) y = Math.max(y, followingTop(previous, photo, air, viewport, roomTop));
        }
      }

      photo.y = y;

      if (grid) heights[column] = y + photo.height + gap;
      else if (mobile) {
        const next = photographs[index + 1];
        cursor = next ? followingTop(photo, next, air, viewport, roomTop) : y + photo.height + air;
      }
      else {
        cursor = y + photo.height * (.38 + photo.random * .12) + air;
        if (index === 0) cursor = 0;
      }
    });

    photographs.forEach(function(photo) {
      photo.drift = driftAt(photo, window.scrollY);
      paint(photo);
      photo.nativeParallax = scrollTimeline && photo.speed > 0;
      if (photo.nativeParallax) {
        const range = parallaxRange(photo, roomTop, viewport);
        photo.element.style.setProperty('--photo-x', photo.x + 'px');
        photo.element.style.setProperty('--photo-from', photo.y + range.from + 'px');
        photo.element.style.setProperty('--photo-to', photo.y + range.to + 'px');
        photo.element.style.setProperty('--scroll-start', range.start + 'px');
        photo.element.style.setProperty('--scroll-end', range.end + 'px');
      }
      photo.element.classList.toggle('scroll-parallax', photo.nativeParallax);
    });
    const bottom = photographs.reduce((max, photo) => Math.max(max, photo.y + photo.height + (photo.upward ? 0 : photo.range)), 0);
    room.style.height = Math.ceil(bottom) + 'px';
    requestFrame();
  }

  // MARK: - Movement

  function paintIntroduction(scroll) {
    const drift = -clamp(scroll, 0, introductionEnd) * introductionSpeed;
    if (drift === introductionDrift) return;
    introductionDrift = drift;
    introduction.style.transform = 'translate3d(0,' + drift + 'px,0)';
  }

  function paint(photo) {
    photo.element.style.transform = 'translate3d(' + photo.x + 'px,' + (photo.y + photo.drift) + 'px,0)';
  }

  function requestFrame() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function scrollFrame() {
    // Native timelines need no JS updates on touch screens. Older browsers
    // still get the same parallax, in one frame shared by all nearby prints.
    if (!scrollTimeline && !reducedMotion.matches || !touchInput.matches && window.innerWidth > 700) requestFrame();
  }

  function driftAt(photo, scroll) {
    // Mobile prints only drift upward as the page advances. No spring or
    // recentering: their position follows the scroll directly in either direction.
    if (photo.upward) {
      const distance = scroll - Math.max(0, roomTop + photo.y - viewport - 200);
      return -clamp(distance * photo.speed, 0, photo.range);
    }
    const distance = scroll + viewport * .5 - roomTop - photo.y - photo.height * .5;
    return clamp(distance * photo.speed, -photo.range, photo.range);
  }

  // Invert the same linear motion for navigation and the grid's visual anchor.
  function scrollFor(photo, screenCenter) {
    if (photo.upward) {
      const start = Math.max(0, roomTop + photo.y - viewport - 200);
      return (roomTop + photo.y + photo.height * .5 + photo.speed * start - screenCenter) / (1 + photo.speed);
    }
    return roomTop + photo.y + photo.height * .5 -
      (screenCenter - viewport * .5 * photo.speed) / (1 - photo.speed);
  }

  function draw() {
    frame = 0;
    const scroll = window.scrollY;
    const center = scroll + viewport * .5;
    if (!scrollTimeline) {
      paintIntroduction(scroll);
      photographs.forEach(function(photo) {
        const drift = driftAt(photo, scroll);
        if (drift === photo.drift) return;
        photo.drift = drift;
        paint(photo);
      });
    }

    if (touchInput.matches || window.innerWidth <= 700) return;
    let current = 0;
    places.forEach(function(place, index) {
      const photo = photographs[place.index];
      const drift = scrollTimeline ? driftAt(photo, scroll) : photo.drift;
      if (roomTop + photo.y + drift <= center) current = index;
    });
    if (current !== activePlace) {
      if (places[activePlace]) places[activePlace].button.removeAttribute('aria-current');
      if (places[current]) places[current].button.setAttribute('aria-current', 'location');
      activePlace = current;
    }
  }

  function stopAnimations() {
    stopEntrance();
    transition++;
    document.body.classList.remove('is-changing-view');
    animations.forEach(animation => animation.cancel());
    animations = [];
    rearranging = false;
  }

  // MARK: - Photographic development on arrival

  const photoStagger = 200;
  let nextExposure = 0;
  const latePrints = new Map();
  // Stop rendering a late exposure once the swipe carries it out of view.
  const printObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) continue;
      latePrints.get(entry.target)?.();
      latePrints.delete(entry.target);
      printObserver.unobserve(entry.target);
    }
  }, { rootMargin: '120px 0px' });

  function nearbyPrint(photo) {
    const scroll = window.scrollY;
    const top = roomTop + photo.y + driftAt(photo, scroll) - scroll;
    return top < window.innerHeight + 120 && top + photo.height > -120;
  }

  function developPrints(photos, delay) {
    const stopPhotos = develop(photos.map(photo => photo.image), { red: () => settings.red, stagger: photoStagger, delay });
    // Captions follow their own photograph, independent of introduction wrapping.
    const stopCaptions = developText(photos.map(photo => photo.caption), { duration: 1000, stagger: photoStagger, delay: delay + 1400 });
    return function() { stopPhotos(); stopCaptions(); };
  }

  function watchThumbnail(photo) {
    const { element, image } = photo;
    function shouldDevelop() {
      // The page entrance owns its batch. Prefetched prints and lightbox
      // return destinations should be ready to show without another entrance.
      return !reducedMotion.matches && settings.effect === 'page' && !detail.isOpen &&
        !document.documentElement.classList.contains('is-loading') && nearbyPrint(photo);
    }
    // Hide the first paint, including progressive decodes. The failure link
    // stays usable while the loader tries a JPEG or waits to reconnect.
    element.classList.add('is-pending');
    image.addEventListener('load', async function ready() {
      const version = entranceVersion;
      const reveal = element.classList.contains('is-pending') && shouldDevelop();
      if (reveal) await image.decode().catch(() => {});
      // A responsive source change can interrupt decode and fire load again.
      if (!image.complete || !image.naturalWidth) return;
      image.removeEventListener('load', ready);
      if (!element.classList.contains('is-pending')) return;
      element.classList.remove('is-pending');
      if (!reveal || version !== entranceVersion || !shouldDevelop()) return;
      // Space simultaneous loads like the opening prints, without a long
      // queue when a fast swipe lands in a dense contact sheet.
      const now = performance.now();
      const delay = latePrints.size ? clamp(nextExposure - now, 0, photoStagger * 2) : 0;
      nextExposure = now + delay + photoStagger;
      latePrints.set(element, developPrints([photo], delay));
      printObserver.observe(element);
    });
  }

  function stopEntrance() {
    entranceVersion++;
    cancelDevelopment();
    printObserver.disconnect();
    latePrints.forEach(stop => stop());
    latePrints.clear();
    document.documentElement.classList.remove('is-loading', 'is-arriving', 'is-entering');
  }

  async function enterGallery() {
    cancelDevelopment();
    const version = ++entranceVersion;
    if (!reducedMotion.matches && settings.effect === 'page') document.documentElement.classList.add('is-loading');
    await Promise.allSettled(photographs.filter(nearbyPrint).map(photo => photo.image.decode()));
    if (version !== entranceVersion) return;
    if (reducedMotion.matches || settings.effect !== 'page') {
      document.documentElement.classList.remove('is-loading');
      arrive();
      return;
    }
    arrive(function(delay) {
      // Scroll may have moved during decode. Leave failed sources pending so
      // a successful fallback still gets its own first exposure.
      const nearby = photographs.filter(photo => nearbyPrint(photo) && photo.image.complete && photo.image.naturalWidth)
        .sort((a, b) => a.y - b.y || a.x - b.x);
      nearby.forEach(photo => photo.element.classList.remove('is-pending'));
      const stopPhotos = developPrints(nearby, delay);
      const stopText = developText(introduction.children, { delay: delay });
      cancelDevelopment = function() { stopPhotos(); stopText(); };
      document.documentElement.classList.remove('is-loading');
    });
  }

  // MARK: - The location rail

  function hoverPlace(index) {
    if (index === hoveredPlace) return;
    if (places[hoveredPlace]) places[hoveredPlace].button.classList.remove('is-hovered');
    if (places[index]) places[index].button.classList.add('is-hovered');
    hoveredPlace = index;
  }

  function revealLocations(index) {
    if (!rail.classList.contains('is-revealed')) {
      places.forEach(function(place, i) {
        place.button.style.setProperty('--reveal-delay', Math.abs(i - index) * 35 + 'ms');
      });
      rail.classList.add('is-revealed');
    }
    hoverPlace(index);
  }

  function hideLocations() {
    if (pointerInRail || rail.querySelector(':focus-visible')) return;
    places.forEach(place => place.button.style.setProperty('--reveal-delay', '0ms'));
    rail.classList.remove('is-revealed');
    hoverPlace(-1);
  }

  function placeAt(y) {
    return clamp(Math.floor((y - railTop) / railStep), 0, places.length - 1);
  }

  rail.addEventListener('pointerenter', function(event) {
    if (!places.length || event.pointerType === 'touch') return;
    const bounds = places[0].button.getBoundingClientRect();
    railTop = bounds.top;
    railStep = bounds.height;
    pointerInRail = true;
    revealLocations(placeAt(event.clientY));
  });
  rail.addEventListener('pointermove', function(event) {
    if (pointerInRail) revealLocations(placeAt(event.clientY));
  });
  rail.addEventListener('pointerleave', function() { pointerInRail = false; hideLocations(); });
  rail.addEventListener('focusin', function(event) {
    const button = event.target.closest('.location');
    if (button) revealLocations(Number(button.dataset.place));
  });
  rail.addEventListener('focusout', function(event) {
    if (!rail.contains(event.relatedTarget)) {
      // Focus is still on the departing button during focusout.
      if (!pointerInRail) {
        places.forEach(place => place.button.style.setProperty('--reveal-delay', '0ms'));
        rail.classList.remove('is-revealed');
        hoverPlace(-1);
      }
    }
  });

  function toggleGrid() {
    changeView(function() { grid = !grid; });
  }

  function toggleMobileLayout() {
    if (window.innerWidth > 700) return;
    changeView(function() {
      mobileLayout = (mobileLayout + 1) % mobileLayouts.length;
      grid = false;
      document.body.dataset.mobileLayout = mobileLayout;
      const label = mobileLayouts[mobileLayout].name + ' ' + (mobileLayout + 1) + '/' + mobileLayouts.length;
      layoutButton.textContent = label;
      layoutButton.setAttribute('aria-label', label + '. Change layout');
    });
  }

  function changeView(update) {
    if (!photographs.length) return;
    const captionsBefore = hasCaptions();
    const atTop = window.scrollY <= 1;
    const introBefore = introduction.getBoundingClientRect();
    // First / Last / Invert / Play: preserve the photograph nearest the eye.
    const before = photographs.map(photo => photo.element.getBoundingClientRect());
    let anchor = 0;
    before.forEach(function(rect, index) {
      if (Math.abs(rect.top + rect.height * .5 - viewport * .5) < Math.abs(before[anchor].top + before[anchor].height * .5 - viewport * .5)) anchor = index;
    });
    stopAnimations();
    update();
    gridButton.setAttribute('aria-pressed', String(grid));
    gridButton.querySelector('.control-label').textContent = grid ? 'Gallery' : 'Grid';
    document.body.classList.toggle('is-grid', grid);
    document.body.classList.toggle('is-changing-view', !reducedMotion.matches);
    layout();
    const photo = photographs[anchor];
    const offset = before[anchor].top + before[anchor].height * .5;
    window.scrollTo({ top: atTop ? 0 : Math.max(0, scrollFor(photo, offset)), behavior: 'instant' });
    paintIntroduction(window.scrollY);
    photographs.forEach(function(photo) {
      photo.drift = driftAt(photo, window.scrollY);
      paint(photo);
    });
    announcement.textContent = grid ? 'Masonry grid view' : window.innerWidth <= 700 ? mobileLayouts[mobileLayout].name + ' mobile layout' : 'Gallery view';

    if (reducedMotion.matches) return;
    const after = photographs.map(photo => photo.element.getBoundingClientRect());
    const version = transition;
    const plans = transitionPlans(before, after, viewport);
    const duration = 720;
    const captionsAfter = hasCaptions();
    rearranging = true;
    const introAfter = introduction.getBoundingClientRect();
    if (introBefore.bottom >= 0 && introBefore.top <= viewport || introAfter.bottom >= 0 && introAfter.top <= viewport) {
      animations.push(introduction.animate(Array.from({ length: 41 }, function(_, index) {
        return { offset: index / 40, translate: '0 ' + (introBefore.top - introAfter.top) * (1 - settle(index / 40)) + 'px' };
      }), { duration: duration, fill: 'both' }));
    }
    plans.forEach(function(plan, order) {
      const photo = photographs[plan.index];
      const first = plan.first;
      const last = plan.last;
      const delay = Math.min(order, 5) * 32;
      // Prints outside the viewport travel through its nearest edge. They stay
      // fully opaque, without an enormous journey from a distant gallery row.
      const fromTop = plan.kind === 'enter' ? clamp(first.top, -first.height - 80, viewport + 80) : first.top;
      const toTop = plan.kind === 'exit' ? clamp(last.top, -last.height - 80, viewport + 80) : last.top;
      animations.push(photo.element.animate(Array.from({ length: 61 }, function(_, step) {
        const progress = settle(step / 60);
        const remaining = 1 - progress;
        const scale = 1 + (first.width / last.width - 1) * remaining;
        return { offset: step / 60, transform:
          'translate3d(' + (photo.x + (first.left - last.left) * remaining) + 'px,' +
          (photo.y + photo.drift + fromTop * remaining + toTop * progress - last.top) + 'px,0) scale(' + scale + ')' };
      }), { duration: duration, delay: delay, fill: 'both' }));
      if (captionsBefore !== captionsAfter) {
        animations.push(photo.caption.animate(Array.from({ length: 41 }, function(_, step) {
          const progress = settle(step / 40);
          const hidden = captionsAfter ? 1 - progress : progress;
          return { offset: step / 40, clipPath: 'inset(0 0 ' + hidden * 100 + '% 0)', translate: '0 ' + -6 * hidden + 'px' };
        }), {
          duration: duration, delay: delay, fill: 'both'
        }));
      }
    });
    Promise.allSettled(animations.map(animation => animation.finished)).then(function() {
      if (version !== transition) return;
      document.body.classList.remove('is-changing-view');
      animations.forEach(animation => animation.cancel());
      animations = [];
      rearranging = false;
      requestFrame();
    });
  }

  function hasCaptions() {
    return legend > 0 && !grid && (window.innerWidth > 700 || mobileLayouts[mobileLayout].captions);
  }

  function toggleLegend() {
    legend = (legend + 1) % 4;
    document.body.dataset.legend = legend;
    const label = ['Metadata hidden', 'Gray coordinates with hover details', 'All metadata visible', 'Gray places with hover coordinates'][legend];
    legendButton.setAttribute('aria-label', label);
    announcement.textContent = label;
    if (!grid) {
      stopAnimations();
      layout();
    }
  }

  // MARK: - Input

  function interruptMotion() {
    if (rearranging) { stopAnimations(); requestFrame(); }
  }

  function measurePhoto(index) {
    // A tap may arrive before the queued JS parallax frame. Paint that same
    // scroll position before reading the thumbnail's presentation geometry.
    if (!scrollTimeline && frame) {
      cancelAnimationFrame(frame);
      draw();
    }
    const photo = photographs[index];
    const box = photo.image.getBoundingClientRect();
    if (!photo.nativeParallax) return box;
    // Scroll timelines sample during rendering. Opening and returning must
    // use the current scroll, even if the DOM still reports the previous one.
    const scroll = window.scrollY;
    const top = roomTop + photo.y + driftAt(photo, scroll) - scroll;
    return { top, bottom: top + box.height, left: box.left, right: box.right,
      width: box.width, height: box.height };
  }

  function ensurePhotoVisible(index, reveal = false) {
    const photo = photographs[index];
    const box = measurePhoto(index);
    const visibleHeight = window.visualViewport?.height || window.innerHeight || viewport;
    if (reveal ? box.top < 0 || box.top + box.height > visibleHeight : box.top + box.height <= 0 || box.top >= visibleHeight) {
      window.scrollTo({ top: Math.max(0, scrollFor(photo, visibleHeight * .5)), behavior: 'instant' });
      cancelAnimationFrame(frame);
      draw();
      return measurePhoto(index);
    }
    return box;
  }

  gridButton.addEventListener('click', toggleGrid);
  legendButton.addEventListener('click', toggleLegend);
  layoutButton.addEventListener('click', toggleMobileLayout);
  window.addEventListener('pagehide', stopEntrance);
  window.addEventListener('scroll', scrollFrame, { passive: true });
  window.addEventListener('wheel', interruptMotion, { passive: true });
  window.addEventListener('touchstart', interruptMotion, { passive: true });
  window.addEventListener('resize', function() {
    // Touch browser bars change height during a swipe. Keep the gallery's
    // geometry stable; the ResizeObserver still handles width/orientation changes.
    if (!touchInput.matches && window.innerWidth > 700 && viewport !== window.innerHeight) { stopAnimations(); layout(); }
  }, { passive: true });
  touchInput.addEventListener('change', function() { stopAnimations(); layout(); });
  reducedMotion.addEventListener('change', function() { stopAnimations(); layout(); });
  document.addEventListener('keydown', function(event) {
    if (detail.isOpen) return;
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
    if (event.target.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]')) return;
    const key = event.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'pageup', 'pagedown', 'home', 'end', ' '].includes(key)) interruptMotion();
    if (key === 'g') { event.preventDefault(); toggleGrid(); }
    if (key === 'l') { event.preventDefault(); toggleLegend(); }
    if (key === '2' && window.innerWidth <= 700) { event.preventDefault(); toggleMobileLayout(); }
    if (key === '0') {
      event.preventDefault();
      const visible = document.body.classList.toggle('has-grid-guides');
      announcement.textContent = visible ? 'Grid guides shown' : 'Grid guides hidden';
    }
  });

  fetch('./photos.json?v=90').then(function(response) {
    if (!response.ok) throw new Error('The photo manifest is unavailable.');
    return response.json();
  }).then(async function(photos) {
    if (!Array.isArray(photos)) throw new Error('The photo manifest is invalid.');
    if (!photos.length) {
      stopEntrance();
      room.setAttribute('aria-busy', 'false');
      message.textContent = 'No photographs yet.';
      return;
    }
    await document.fonts.ready;
    prepare(photos);
    const { initial: linkedPhoto, restoreScroll } = connectPhotoLinks(photographs, detail);
    connectPhotoSharing(photographs, linkedPhoto);
    restoreScroll();
    cancelAnimationFrame(frame);
    draw();
    arrive.onRestore(function() {
      layout();
      restoreScroll();
      cancelAnimationFrame(frame);
      draw();
      const number = Number(location.pathname.match(/^\/fotografia\/(\d+)\/?$/)?.[1]);
      const index = photographs.findIndex(photo => photo.number === number);
      if (index >= 0) arrive(null, () => detail.isOpen ? undefined : detail.open(index, { reveal: true }));
      else enterGallery();
    });
    if (linkedPhoto >= 0) {
      ensurePhotoVisible(linkedPhoto);
      document.documentElement.classList.remove('is-loading');
      arrive(null, () => detail.open(linkedPhoto, { reveal: true }));
    } else enterGallery();
  }).catch(function(error) {
    stopEntrance();
    room.setAttribute('aria-busy', 'false');
    message.textContent = 'The photographs couldn’t load. Please refresh to try again.';
    console.error(error);
  });
})();
