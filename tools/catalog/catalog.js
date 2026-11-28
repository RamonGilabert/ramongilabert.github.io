(function() {
  'use strict';
  const form = document.querySelector('#metadata');
  const list = document.querySelector('#thumbnails');
  const search = document.querySelector('#search');
  const filter = document.querySelector('#filter');
  const saveButton = document.querySelector('#save');
  const state = document.querySelector('#save-state');
  const notice = document.querySelector('#notice');
  const fields = document.querySelector('#fields');
  const results = document.querySelector('#place-results');
  const storageKey = 'fotografia-catalog-v1';
  let photos = [];
  let revision = '';
  let drafts = {};
  let selected = new Set();
  let active = '';
  let saving = false;
  let lookup = 0;
  let draftTimer = 0;

  function merged(id) { return Object.assign({}, photos.find(photo => photo.id === id), drafts[id]); }
  function message(text, error) { notice.textContent = text; notice.classList.toggle('error', !!error); }
  function storeDraft() {
    clearTimeout(draftTimer);
    try { localStorage.setItem(storageKey, JSON.stringify({ revision: revision, drafts: drafts })); }
    catch (_) { message('Browser draft storage is unavailable. Save or export your changes before closing.', true); }
  }
  function updateState() {
    const count = Object.keys(drafts).length;
    state.textContent = saving ? 'Saving…' : count ? count + ' edited · not yet applied' : 'All changes saved';
    saveButton.disabled = saving || !count;
    saveButton.textContent = count ? 'Save ' + count + (count === 1 ? ' photo' : ' photos') : 'Save changes';
    fields.disabled = saving || !photos.length;
    list.querySelectorAll('.thumbnail').forEach(button => button.classList.toggle('edited', !!drafts[button.dataset.id]));
  }
  function apply(patch) {
    selected.forEach(function(id) {
      const original = photos.find(photo => photo.id === id);
      const draft = Object.assign({}, drafts[id], patch);
      Object.keys(draft).forEach(key => {
        const base = original[key] ?? (['latitude', 'longitude'].includes(key) ? null : key === 'metadataReviewed' ? false : key === 'coordinateAccuracy' ? 'approximate' : '');
        if (draft[key] === base) delete draft[key];
      });
      if (Object.keys(draft).length) drafts[id] = draft;
      else delete drafts[id];
    });
    updateState();
    renderPreview();
    clearTimeout(draftTimer);
    draftTimer = setTimeout(storeDraft, 180);
  }
  function filtered() {
    const query = search.value.trim().toLowerCase();
    return photos.filter(function(original) {
      const photo = merged(original.id);
      if (query && ![photo.id, photo.alt, photo.location, photo.group, photo.camera, photo.lens, photo.locationDescription].join(' ').toLowerCase().includes(query)) return false;
      if (filter.value === 'unreviewed') return !photo.metadataReviewed;
      if (filter.value === 'coordinates') return !Number.isFinite(photo.latitude) || !Number.isFinite(photo.longitude);
      if (filter.value === 'camera') return !photo.camera;
      if (filter.value === 'lens') return !photo.lens;
      if (filter.value === 'edited') return !!drafts[photo.id];
      return true;
    });
  }
  function renderList() {
    const fragment = document.createDocumentFragment();
    const visible = filtered();
    visible.forEach(function(photo) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'thumbnail';
      button.classList.toggle('edited', !!drafts[photo.id]);
      button.classList.toggle('reviewed', !!photo.metadataReviewed);
      button.dataset.id = photo.id;
      button.setAttribute('aria-pressed', String(selected.has(photo.id)));
      button.setAttribute('aria-label', photo.alt || photo.location || photo.id);
      button.title = photo.location || 'Location not yet recorded';
      const image = document.createElement('img');
      image.src = '/fotografia/images/' + photo.id + '-640.webp';
      image.alt = '';
      image.loading = 'lazy';
      button.append(image);
      fragment.append(button);
    });
    list.replaceChildren(fragment);
    document.querySelector('#count').textContent = visible.length + ' / ' + photos.length;
  }
  function renderPreview() {
    if (!active) return;
    const photo = merged(active);
    const image = document.querySelector('#photo');
    const source = '/fotografia/' + photo.src;
    if (image.getAttribute('src') !== source) image.src = source;
    image.alt = photo.alt || 'Selected photograph';
    const coordinates = Number.isFinite(photo.latitude) && Number.isFinite(photo.longitude);
    document.querySelector('#coordinate-preview').textContent = coordinates ? photo.latitude + ', ' + photo.longitude : 'Coordinates to be added';
    document.querySelector('#equipment-preview').textContent = [photo.camera, photo.lens].filter(Boolean).join(', ');
    const map = document.querySelector('#map');
    map.hidden = !coordinates;
    if (coordinates) map.href = 'https://www.openstreetmap.org/?mlat=' + photo.latitude + '&mlon=' + photo.longitude + '#map=13/' + photo.latitude + '/' + photo.longitude;
    document.querySelector('#exif').textContent = photo.focalLength ? 'Original EXIF: ' + photo.focalLength + 'mm' + (photo.aperture ? ', f/' + photo.aperture : '') + '. Lens model not inferred.' : '';
  }
  function renderEditor() {
    lookup++;
    results.replaceChildren();
    const chosen = [...selected].map(merged);
    if (!chosen.length) return;
    document.querySelector('#selection-title').textContent = chosen.length > 1 ? chosen.length + ' photographs selected · edits apply to all' : (photos.findIndex(photo => photo.id === active) + 1) + ' / ' + photos.length + ' · ' + active;
    form.querySelectorAll('[name]').forEach(function(input) {
      const values = chosen.map(photo => photo[input.name] ?? (input.name === 'metadataReviewed' ? false : input.name === 'coordinateAccuracy' ? 'approximate' : ''));
      const common = values.every(value => value === values[0]);
      if (input.type === 'checkbox') { input.checked = common && !!values[0]; input.indeterminate = !common; }
      else {
        input.value = common ? values[0] : '';
        if (input.tagName === 'INPUT' || input.tagName === 'TEXTAREA') {
          if (!input.dataset.placeholder) input.dataset.placeholder = input.placeholder;
          input.placeholder = common ? input.dataset.placeholder : 'Mixed — type to update all selected';
        }
      }
    });
    renderPreview();
    updateState();
  }
  function choose(id) {
    selected = new Set([id]);
    active = id;
    renderList(); renderEditor();
  }
  function next(direction) {
    const visible = filtered();
    if (!visible.length) return;
    const index = visible.findIndex(photo => photo.id === active);
    choose(visible[Math.max(0, Math.min(visible.length - 1, index < 0 ? 0 : index + direction))].id);
  }
  async function save() {
    if (saving || !form.reportValidity()) return false;
    const changes = Object.entries(drafts).map(([id, values]) => ({ id: id, ...values }));
    if (!changes.length) return true;
    const invalid = changes.find(change => {
      const photo = merged(change.id);
      return (photo.latitude == null) !== (photo.longitude == null);
    });
    if (invalid) { choose(invalid.id); message('Enter both latitude and longitude, or clear both.', true); return false; }
    saving = true; storeDraft(); updateState();
    try {
      const response = await fetch('/catalog/api/photos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: revision, changes: changes }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not save changes.');
      photos = data.photos; revision = data.revision; drafts = {}; storeDraft();
      renderList(); renderEditor();
      message('Saved to the local gallery. A backup of the previous metadata was kept. Refresh the gallery to see your edits.');
      return true;
    } catch (error) { message(error.message, true); return false; }
    finally { saving = false; updateState(); }
  }

  list.addEventListener('click', function(event) {
    const button = event.target.closest('button[data-id]');
    if (!button) return;
    const id = button.dataset.id;
    if (event.shiftKey && active) {
      const ids = filtered().map(photo => photo.id);
      const a = ids.indexOf(active), b = ids.indexOf(id);
      if (a >= 0) selected = new Set(ids.slice(Math.min(a, b), Math.max(a, b) + 1));
      else selected = new Set([id]);
    } else if (event.metaKey || event.ctrlKey) {
      if (selected.has(id) && selected.size > 1) selected.delete(id);
      else selected.add(id);
    } else selected = new Set([id]);
    active = selected.has(id) ? id : [...selected][0];
    renderList(); renderEditor();
  });
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', function(event) {
    const input = event.target;
    if (!input.name) return;
    let value = input.type === 'checkbox' ? input.checked : input.type === 'number' ? input.value === '' ? null : Number(input.value) : input.value;
    apply({ [input.name]: value });
  });
  saveButton.addEventListener('click', save);
  document.querySelector('#previous').addEventListener('click', () => next(-1));
  document.querySelector('#next').addEventListener('click', () => next(1));
  search.addEventListener('input', renderList);
  filter.addEventListener('change', renderList);
  document.querySelector('#select-visible').addEventListener('click', function() {
    selected = new Set(filtered().map(photo => photo.id));
    if (!selected.size) return;
    if (!selected.has(active)) active = [...selected][0];
    renderList(); renderEditor();
  });
  document.querySelector('#select-one').addEventListener('click', () => { if (active) choose(active); });
  document.querySelector('#copy-equipment').addEventListener('click', function() {
    const previous = photos[photos.findIndex(photo => photo.id === active) - 1];
    if (!previous) return message('This is the first photo.');
    const source = merged(previous.id);
    const patch = {};
    if (source.camera) patch.camera = source.camera;
    if (source.lens) patch.lens = source.lens;
    apply(patch); renderEditor();
  });
  document.querySelector('#review-next').addEventListener('click', async function() {
    apply({ metadataReviewed: true });
    if (await save()) next(1);
  });
  document.querySelector('#find-place').addEventListener('click', async function() {
    const query = form.elements.location.value.trim() || form.elements.locationDescription.value.trim();
    if (!query) return message('Add a rough place name or landmark first.', true);
    const request = ++lookup;
    const targets = [...selected];
    results.textContent = 'Looking up approximate places…';
    try {
      const response = await fetch('/catalog/api/places?q=' + encodeURIComponent(query));
      const data = await response.json();
      if (request !== lookup) return;
      if (!response.ok) throw new Error(data.error || 'Place search is unavailable.');
      results.replaceChildren();
      if (!data.results.length) { results.textContent = 'No matches. Try a town, landmark, or region; keep longer details in the description.'; return; }
      data.results.forEach(function(place) {
        const button = document.createElement('button');
        button.type = 'button'; button.textContent = place.name;
        const detail = document.createElement('small');
        detail.textContent = place.latitude + ', ' + place.longitude + ' · approximate ' + place.type;
        button.append(detail);
        button.addEventListener('click', function() {
          if (targets.join() !== [...selected].join()) return;
          apply({ latitude: place.latitude, longitude: place.longitude, coordinateAccuracy: 'approximate', coordinateSource: place.source });
          renderEditor(); message('Approximate point selected. Save changes to apply it to the gallery.');
        });
        results.append(button);
      });
    } catch (error) { if (request === lookup) { results.textContent = error.message; } }
  });
  document.querySelector('#export').addEventListener('click', function() {
    const blob = new Blob([JSON.stringify(photos.map(photo => merged(photo.id)), null, 2) + '\n'], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a'); link.href = url; link.download = 'fotografia-metadata.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  window.addEventListener('beforeunload', function(event) {
    storeDraft();
    if (Object.keys(drafts).length) { event.preventDefault(); event.returnValue = ''; }
  });
  document.addEventListener('keydown', function(event) {
    if (event.target.closest('input, textarea, select') || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'ArrowRight') { event.preventDefault(); next(1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); next(-1); }
  });

  fetch('/catalog/api/photos').then(async function(response) {
    if (!response.ok) throw new Error('Start the local catalog server with python3 tools/serve.py.');
    const data = await response.json(); photos = data.photos; revision = data.revision;
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) || '{}');
      if (stored.drafts && typeof stored.drafts === 'object') {
        drafts = Object.fromEntries(Object.entries(stored.drafts).filter(([id]) => photos.some(photo => photo.id === id)));
        if (Object.keys(drafts).length) message(stored.revision === revision ? 'Your unsaved draft was restored.' : 'Your draft was restored over newer metadata. Review it before saving.');
      }
    } catch (_) { message('The previous browser draft could not be read.', true); }
    ['camera', 'lens', 'group'].forEach(function(key) {
      const datalist = document.querySelector('#' + ({ camera: 'cameras', lens: 'lenses', group: 'groups' }[key]));
      [...new Set(photos.map(photo => photo[key]).filter(Boolean))].sort().forEach(value => { const option = document.createElement('option'); option.value = value; datalist.append(option); });
    });
    if (photos.length) choose(photos[0].id);
  }).catch(error => message(error.message, true));
})();
