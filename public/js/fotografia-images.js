// Only photographs that have exhausted both files participate in recovery.
export function createThumbnailLoader() {
  const failed = new Map();
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) failed.get(entry.target)?.schedule();
    }
  }, { rootMargin: '250px' });

  function retryFailed() {
    for (const retry of [...failed.values()]) retry.start();
  }
  window.addEventListener('online', retryFailed);
  window.addEventListener('pageshow', event => { if (event.persisted) retryFailed(); });

  return function loadThumbnail(image, photo, fallbackSrc, figure) {
    let timer;
    function start() {
      clearTimeout(timer);
      failed.delete(figure);
      if (photo.srcset) image.srcset = photo.srcset;
      image.src = photo.src;
    }
    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(start, 1000);
    }
    image.addEventListener('error', () => {
      image.style.visibility = 'hidden';
      if (image.getAttribute('src') !== fallbackSrc) {
        // Safari will keep selecting the failed candidate while srcset is set.
        image.removeAttribute('srcset');
        image.src = fallbackSrc;
        return;
      }
      figure.classList.add('unavailable');
      failed.set(figure, { start, schedule });
      // Keep observing through retries. A persistent failure gets another
      // attempt only on re-entry, reconnection or a restored page.
      observer.observe(figure);
    });
    image.addEventListener('load', () => {
      clearTimeout(timer);
      failed.delete(figure);
      observer.unobserve(figure);
      figure.classList.remove('unavailable');
      image.style.visibility = '';
    });
    start();
  };
}
