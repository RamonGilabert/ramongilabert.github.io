// Static route documents serve crawlers; keep browser share sheets in sync too.
export function connectPhotoSharing(photographs, initial = -1) {
  const origin = 'https://gilabert.design';
  function update(index) {
    const photo = photographs[index];
    const title = photo ? (photo.location || 'Fotografia') + ' — Ramon Gilabert' : 'Fotografia — Ramon Gilabert';
    const description = photo ? photo.image.alt || photo.location || 'Fotografia' : 'Time, held still. Photographs from travels and experiments.';
    const url = origin + '/fotografia/' + (photo ? photo.number : '');
    const image = origin + '/fotografia/share/' + (photo ? encodeURIComponent(photo.id) : 'gallery') + '.jpg';
    const alt = photo ? description : 'Two photographs from Japan arranged in the Fotografia gallery grid.';
    const properties = { 'og:title': title, 'og:description': description, 'og:url': url,
      'og:image': image, 'og:image:type': 'image/jpeg', 'og:image:width': photo ? 1280 : 1200,
      'og:image:height': photo ? Math.round(1280 * photo.ratio) : 630, 'og:image:alt': alt };
    for (const [name, value] of Object.entries(properties)) {
      document.querySelector('meta[property="' + name + '"]')?.setAttribute('content', value);
    }
    for (const [name, value] of Object.entries({ title, description, image, 'image:alt': alt })) {
      document.querySelector('meta[name="twitter:' + name + '"]')?.setAttribute('content', value);
    }
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', url);
    document.querySelector('meta[name="description"]')?.setAttribute('content', description);
    document.title = title;
  }
  window.addEventListener('photochange', event => update(event.detail.index === null ? -1 : event.detail.index));
  update(initial);
}
