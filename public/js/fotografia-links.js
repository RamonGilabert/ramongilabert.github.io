// Permanent photo numbers belong to the manifest, independently of gallery order.
// Opening adds one history entry; browsing changes that entry, so Back closes.
export function connectPhotoLinks(photographs, detail) {
  const gallery = '/fotografia/';
  const numbers = new Map(photographs.map((photo, index) => [photo.number, index]));
  let active = -1;
  let following = false;
  let navigation = 0;
  let returningToGallery = false;
  // This document owns gallery scroll for every entry, including modal history.
  // Full-page returns restore only after the gallery has rebuilt its geometry.
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  const scrollKey = typeof history.state?.fotografiaScrollKey === 'string' ? history.state.fotografiaScrollKey :
    window.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  // Install the key before navigation: reload can clone state before pagehide.
  history.replaceState({ ...history.state, fotografiaScrollKey: scrollKey }, '');
  const storageKey = 'fotografia-scroll:' + scrollKey;
  window.addEventListener('pagehide', function() {
    const position = { x: window.scrollX, y: window.scrollY };
    try { sessionStorage.setItem(storageKey, JSON.stringify(position)); } catch (_) {}
    history.replaceState({ ...history.state, fotografiaScroll: position }, '');
  });
  function restoreScroll() {
    let saved = history.state?.fotografiaScroll;
    try {
      const stored = JSON.parse(sessionStorage.getItem(storageKey));
      if (stored && Number.isFinite(stored.y) && stored.y >= 0) saved = stored;
    } catch (_) {}
    if (!saved || !Number.isFinite(saved.y) || saved.y < 0) return;
    window.scrollTo({ left: Number.isFinite(saved.x) ? saved.x : 0, top: saved.y, behavior: 'instant' });
  }

  function routeFromURL() {
    const match = location.pathname.match(/^\/fotografia\/(\d+)\/?$/);
    if (match) return { photo: true, index: numbers.get(Number(match[1])) ?? -1 };
    if (/^\/fotografia(?:\/|\/index\.html)?$/.test(location.pathname)) return { photo: false, index: -1 };
    return null;
  }

  function galleryState() {
    const state = { ...history.state };
    delete state.photoDetail;
    return state;
  }

  function updatePhotoURL(index) {
    const route = routeFromURL();
    if (!route || !photographs[index] || route.index === index) return;
    const path = gallery + photographs[index].number + location.search;
    if (route.photo) history.replaceState(history.state, '', path);
    else history.pushState({ ...history.state, photoDetail: true }, '', path);
  }

  const initial = routeFromURL()?.index ?? -1;

  window.addEventListener('photochange', function(event) {
    const index = event.detail.index;
    active = index === null ? -1 : index;
    if (following || returningToGallery) return;
    const route = routeFromURL();
    if (!route) return;
    if (index === null) {
      if (!route.photo) return;
      if (history.state?.photoDetail) {
        returningToGallery = true;
        history.back();
      }
      else history.replaceState(galleryState(), '', gallery + location.search);
    } else updatePhotoURL(index);
  });

  window.addEventListener('popstate', async function() {
    const route = routeFromURL();
    const completedReturn = returningToGallery && route && !route.photo && history.state?.fotografiaScrollKey === scrollKey;
    returningToGallery = false;
    if (!route) return;
    // This traversal belongs to the photo that already closed. A fresh tap
    // may already be open or decoding; it must keep ownership of the lightbox.
    if (completedReturn) {
      if (active >= 0) updatePhotoURL(active);
      return;
    }
    if (!following && route.index === active && (active >= 0 || !detail.isOpen)) return;
    const version = ++navigation;
    following = true;
    if (detail.isOpen) {
      await new Promise(function(resolve) {
        function closed(event) {
          if (event.detail.index !== null) return;
          window.removeEventListener('photochange', closed);
          resolve();
        }
        window.addEventListener('photochange', closed);
        // Closing a pending image load also emits photochange(null).
        detail.close();
      });
    }
    if (version !== navigation) return;
    following = false;
    const current = routeFromURL();
    // Do not await decoding: another Back/Forward must be able to cancel it.
    if (current && current.index >= 0) detail.open(current.index, { reveal: true });
  });

  return { initial: initial, restoreScroll: restoreScroll };
}
