# Fotografia

Run from this repository:

```sh
python3 tools/serve.py --port 8081
```

Open <http://127.0.0.1:8081/fotografia/> or the local editor at <http://127.0.0.1:8081/catalog/>. There is no package installation or build step. The existing `public` directory remains the site root; `public/fotografia/index.html` serves the new route. Hosting must publish `public` as the web root.

## Homepage and shared controls

The homepage shares Fotografia’s thirteen-column grid, paper and Graphik. Its labels are Ramon Gilabert, Interaction Designer, Fotografia, and Contact. The homepage always uses the compact four-line layout. `contact.js` preserves the original ROT13 address and subject.

- `k` opens the keyboard reference. Escape, Close, or the backdrop dismisses it; Tab stays within the panel.
Page-entrance development is the fixed default: photographs reveal over 2.4 seconds with a 200ms stagger. The former `d` toggle and its saved preference are retired. Opening a photograph from the gallery scales from its thumbnail, as in the approved page-entrance mode.
- `9` reloads from the top with the selected treatment. Page development and the compact homepage layout are fixed; saved preview overrides are ignored. Red tint starts off on a fresh load.
- `r` toggles red development tint. It emerges within visible image detail and disappears as full color returns.
The former `3` homepage-layout shortcut is retired. The four compact lines retain their 220ms development stagger.
The linked **Ramon Gilabert** credit follows the introduction as the next line, with the same left edge and line height. It is gray at rest and darkens on hover or keyboard focus. No dash is shown. The homepage, gallery introduction, and not-found page use the same `.text-lockup` layout in `site.css`: 112px from the top on desktop and 72px on mobile, with shared responsive Graphik sizing and 1.35 line height. All links in the homepage/not-found layout share the hover fade.

Page links use actual DOM fades. Text exits over 480ms with the existing ease-out; photographs exit more gently over 650ms using `cubic-bezier(.4, 0, .2, 1)`. Both use a 55ms outgoing stagger capped at 220ms. Incoming elements fade over 640ms: text has a 70ms stagger capped at 280ms; photos use a separate 180ms stagger starting at 140ms, capped at 860ms total delay. Back/Forward replays the selected fade or development entrance after restoring preferences and recalculating gallery layout. Native viewport fades are skipped. The former `1`, `h`, `f`, `t`, and `m` experiments and their stored preferences are retired. Reduced motion skips the animations.

## Gallery interaction

- `0` toggles guides from the active layout’s actual columns, gutters, and margins. Guides never intercept input.
- `g` switches between the gallery and a 2–4-column masonry grid while preserving the nearby photograph or the top of the page. Prints move and resize directly on a 720ms spring, staggered by 32ms up to 160ms. Captions slide and clip away without fading. Rapid toggles preserve current positions; scrolling cancels this rearrangement.
- `l` cycles hidden metadata, coordinates with hover equipment, all metadata, and place names with hover coordinates/equipment. Place names are the default. Hover text uses reserved space, so revealing it does not shift the layout. Grid mode has no captions. Mobile taps open detail instead of revealing inline metadata.
- On mobile (up to 700px), `2` cycles **Single**, **Varied**, **Scattered**, **Small**, and **List**. Varied is the default. Single uses the full width inside the margins; Varied uses 13 columns; Scattered and Small use 17. Small and List hide captions. Mobile gallery prints use subtly different parallax speeds with minimum visible gaps: 52px in Varied, 40px in Single/Small, and 28px in Scattered. List scrolls natively with a 24px gap. There are no special reductions to the opening gaps. Switching preserves the nearby photo.
- The right-edge location rail reveals on hover or keyboard focus. Activate a location to scroll there. Phones and tablets keep the rail hidden, including iPads with a trackpad attached. The layout label stays hidden.
- Desktop hover or keyboard focus applies the red darkroom treatment. Development suppresses that treatment and hover metadata until it finishes; hovering and ordinary scrolling do not cancel development. Press feedback uses the same tight, critically damped spring for navigation links, buttons, thumbnails, and lightbox images. Text scales to 97% and photographs to 98.5%; release retargets to 100% with the current velocity. Thumbnail pressing scales the image and its red layer together while keeping the hit area fixed. Scrolling cancels a touch press; reduced motion skips it. Touchscreens do not receive desktop hover dimming.
- Click or tap to open detail. Gallery clicks scale the photograph from its thumbnail. Direct numbered links still use lightbox development on a light background: a 500ms cover holds for 140ms, then the image develops over 2.4 seconds. `b` switches the background between light and black. The SVG exposure filter exists only while needed.
- Closing reveals the selected photograph in the gallery. If its thumbnail is offscreen, the gallery centers it under the detail before closing; otherwise its scroll position stays unchanged. Scaling modes return to that thumbnail. Lightbox development also closes with a fade. An interrupted development keeps its current exposure while red tint decays over 220ms. The backdrop follows a retargetable 8/s spring toward transparency. A fresh pointer press can interrupt any close immediately. Tapping another visible thumbnail opens that photo in the existing modal, retaining the current backdrop; the last tap wins if decoding finishes out of order. Old wheel momentum cannot reopen an explicit Close, Escape, background tap, or history close. Scale and vertical offset return at the same softer 12/s pace, preserving the visible position without a curved detour. The selected gallery caption stays hidden from opening through interactive dismissal and starts fading back as soon as dismissal is committed, while the photo returns.
- Native hover resumes immediately when the gallery reappears. Pointer-opened detail returns focus to the gallery; keyboard-opened detail returns it to the selected thumbnail, without an additional focus scroll. The thumbnail reappears at the handoff. Its caption uses the existing 250ms CSS fade from the first return frame, with no second animation after landing. The caption follows the moving photo’s bottom edge so the image cannot wipe across the letters. A held drag keeps it hidden; reopening hides it immediately, and another photo does not cancel its return fade.
- Horizontal navigation uses a critically damped 16/s spring. Touch and mouse drags follow the pointer directly, then choose the current or one neighboring photograph from distance and release speed. Arrow keys retarget the same spring. Landing preserves the current position and bounds the existing velocity for the new destination.
- Where `WheelEvent.momentum` is available, physical trackpad samples retarget the spring as the fingers move. The first inertial event chooses the current or one neighboring destination from physical travel and speed; the remaining OS momentum is consumed. A new physical phase immediately interrupts the previous motion, preserving the displayed position and choosing its destination relative to the previous intended index. Each physical swipe targets at most one neighboring photo. If no inertia follows, 180ms of quiet settles the stopped stroke using its distance alone; this completion timer never gates fresh input. Browsers without the momentum flag use native horizontal scrolling with mandatory snapping, whose travel and landing follow browser behavior.
- Vertical touch pulls use springs: slow short pulls return at 18/s; quick downward flicks dismiss using 240ms of projected release speed against 14% of viewport height, bounded to 90–140px. At least 24px of travel is required, and pausing or reversing removes the flick intent. A vertical pull takes over the currently displayed opening frame; the opening scale stops at that value until release so it cannot move against the finger. The lightbox also cancels native touch panning inside the active dialog. That guard releases at committed dismissal, before the return animation settles, and never listens on the gallery or document. Vertical trackpad input retargets the pull and backdrop springs; dismissal triggers at 18% of viewport height, bounded to 110–180px. A reversal can interrupt gesture dismissal. After closing, a wheel guard consumes the old inertial tail until 180ms of quiet; a fresh physical event with `momentum: false` releases the guard immediately. Committed dismissal restores native page input immediately. Control-wheel zoom bypasses the handler.
- The opening exposure stays attached to its photograph and continues during gestures. Adjacent photographs appear fully developed, with independent metadata timing. A vertical drag takes control of movement and backdrop without restarting the reveal.
- Every photo is a native link such as `/fotografia/1`. Opening pushes one history entry; browsing replaces it. Back closes detail and Forward reopens it. Direct links accept a trailing slash, open with development, and close to `/fotografia/`. Links support copying and opening in another tab. The gallery owns its scroll history: full-page departures save the position under a per-entry session key, and full-page returns restore it after layout. Photo entries inherit the same key, and reloads can read the latest position even when the browser captured older history state. Modal Back/Forward keeps the currently selected photograph’s return position.
- Detail shows place, coordinates, and camera/lens on separate bottom-left lines, with Close at the top right. These controls stay outside the horizontal scroller so its viewport cannot clip the text. Mobile captions sit 24px from the bottom (or the safe-area inset plus 12px), without an unused minimum-height spacer. Images fit between these controls, including wrapped text and safe areas. Outside taps and Escape close; background drags remain swipes. The ordinary dialog uses `aria-modal` and inert page siblings while active. Tab stays on Close and Escape dismisses it; touch, wheel, and keyboard handlers block background scrolling. The document keeps visible overflow and its default overscroll behavior throughout opening and dismissal. The lightbox never toggles a root scroll class or changes Safari’s native bounce state; touch, wheel, and keyboard containment stay in the existing input handlers. During a downward touch pull, the gallery stays covered for the first 8% of the viewport, then reveals with a smooth progression through 70%.

Detail keeps one stable slot per photograph, currently 94, while loading at most five image panels around the visible photo. Slots are created after the manifest arrives and keep their geometry while nearby image contents are recycled. The dialog stays absolutely positioned in the document with visible overflow throughout opening, interaction, and return. It sets `open` directly and never calls `showModal()`, so Safari does not create a native top-layer backdrop or promote/demote the page during presentation. Opening anchors it at the current scroll offset. The dialog and horizontal stage fill the full large viewport (`100lvh`, with a `100vh` minimum); controls and image fitting use the dynamic viewport and local layer coordinates. The same fading background extends above and below that frame by the larger of the corresponding safe-area inset and the toolbar height range (`100lvh - 100svh`), covering the gallery behind Safari’s translucent bars. This changes only the paper bounds, not image placement, controls, or the scrolling lifecycle. A temporary `v66` label at the top left of the gallery and lightbox identifies this release while checking iOS viewport behavior. During a scale return, the selected panel leaves the clipped horizontal scroller so it can reach a thumbnail below the visible viewport. Reopening anchors the same layer at the new scroll position while preserving the displayed image and spring velocity. At committed dismissal, page siblings stop being inert and the dialog becomes pointer-transparent immediately; the gallery can scroll or receive another photo tap while the same image returns. The same ordinary page layer remains open without a native close/reopen cycle, rerunning dialog autofocus, or resetting page scroll. Focus returns at dismissal; settling does not refocus a page that may already be scrolling. The returning thumbnail remains a native click target, and tapping it resumes the current spring. A queued event from a completed close does not clear an immediately reopened dialog. The same decoded image node moves back into its slot on interruption or completion, retaining its coordinates and spring velocity. While the page scrolls, the target follows the thumbnail’s extra parallax drift; height-only toolbar changes preserve the image frame throughout a touch interaction, including the held pull and its return. Width/orientation changes still update it; desktop height changes update it when no pointer or return is active. One animation loop drives exact critically damped springs, including horizontal movement at 16/s, opening scale at 15/s, and the coupled return at 12/s. The spring writes the actual stage scroll position with snapping disabled. During the older-browser wheel fallback, native scrolling exclusively owns that position and enables snapping; scroll events do not overwrite a running spring. Decoded image nodes remain stable while their panels are retained. Metadata updates below 1% opacity before arrival, then fades back as the image settles. The loop stops when settled. Reduced motion disables development, parallax, rearrangement, and smooth navigation. Unverified aperture values are omitted from gallery lens captions; complete models remain in the catalog.

## Local catalog

The catalog lives in `tools/catalog/`, outside the published `public` folder. `tools/serve.py` serves it only on loopback, alongside the gallery. It uses Python’s standard library and vanilla JavaScript.

1. Select a photo, Shift-click a range, or Command/Control-click to add photos. Edits apply to all selected photos.
2. Add a rough location and a description of where you were. Camera and lens can be filled independently. Filter the index to find missing coordinates, camera, or lens information.
3. **Find approximate coordinates** searches the place name through [Photon](https://github.com/komoot/photon) using OpenStreetMap data. Choose a candidate and check its map if needed. Searches happen only on an explicit click, are cached locally, and are limited to one per second. `FOTOGRAFIA_GEOCODER` can override the Photon-compatible endpoint. Longer contextual descriptions are saved for later refinement, rather than treated as exact GPS.
4. **Save changes** writes `public/fotografia/photos.json` atomically and keeps the previous file in `.catalog-backups/`. It preserves fields you did not edit and rejects stale saves from another window. Refresh the gallery to see saved edits.
5. **Export JSON** downloads the current metadata including unsaved edits, so you can send it back for further cataloging. Drafts also survive reloads in this browser. **Mark reviewed, save & next** speeds up a full pass.

The editor accepts `location`, `locationDescription`, `group`, `camera`, `lens`, `latitude`, `longitude`, `coordinateAccuracy` (`approximate` or `exact`), `coordinateSource`, and `metadataReviewed`. Coordinates must be provided or cleared as a pair. The gallery shows place and coordinate information above camera plus lens. No approximation symbol is rendered. Confidence and sources remain in the data and the location tooltip distinguishes estimated locations from recorded coordinates.

All 94 photographs have cleaned descriptions, coordinates, camera, and lens information following the November 27 catalog review. Place matches have 52 high, 19 medium, and 23 low confidence ratings. Coordinates are researched place estimates rather than recovered capture GPS. `coordinateUncertaintyMeters` is an editorial search radius, not a statistical accuracy claim. The full reasoning, equipment inferences, and references are in `docs/location-evidence.json`; the original rough notes remain in `.catalog-backups/`. No `(0, 0)` placeholders were treated as GPS.

Phone images use their fixed Fusion lens. Q3 43 images use the fixed APO-Summicron 43mm f/2 ASPH. The user’s M-lens inventory supplies Summicron 90mm, Summicron 35mm, Summilux 50mm, and Artisans 50mm; uncertain lens generations are not invented. Four San Francisco 50mm assignments and the Zeiss 55mm model remain documented inferences.
Validation: `python3 -m unittest discover -s tools -p 'test_catalog.py'` covers bulk writes, backup preservation, coordinate validation, atomic rejection, and stale-edit protection.

## Photos

`public/fotografia/photos.json` is the only content manifest. Entries are grouped by `group` in first-appearance order, preserving their order within each place; missing groups fall back to city, country, location, then Elsewhere. Each entry has a unique positive integer `number` used by `/fotografia/N`. The initial 94 numbers follow the displayed gallery order, but numbers remain unchanged when photos are reordered or regrouped. Preserve existing numbers. New photos require an entry, local files, and route generation; no layout edits are needed.

```json
{
  "id": "unique-photo-name",
  "width": 6000,
  "height": 4000,
  "alt": "A brief description of what is visible.",
  "location": "Tokyo, Japan",
  "group": "Japan",
  "camera": "Leica M11",
  "lens": "",
  "latitude": 35.67686,
  "longitude": 139.763895,
  "coordinateAccuracy": "approximate",
  "locationDescription": "",
  "source": "https://unsplash.com/photos/your-photo-id",
  "src": "images/unique-photo-name-1280.webp",
  "srcset": "images/unique-photo-name-640.webp 640w, images/unique-photo-name-1280.webp 1280w"
}
```

The example omits `number` intentionally: leave it out for a new photograph, then run the generator to assign the next number after the current maximum. It rejects invalid or duplicate numbers and IDs without renumbering existing entries.

```sh
python3 tools/generate_photo_routes.py
python3 tools/generate_photo_routes.py --check
```

The generator copies `public/fotografia/index.html` into `public/fotografia/<number>/index.html` for every photograph. Each copy has `<base href="/fotografia/">` so shared assets resolve correctly, plus its own canonical and Open Graph URL. These are ordinary static documents for direct GitHub Pages loads, not a 404 fallback. Regenerate after adding photographs or changing the gallery template, including asset version references. `--check` verifies the manifest numbers and generated documents without writing files.

Dimensions describe the original aspect ratio; images are never cropped. For your next upload, export 640px and 1280px wide WebP versions, with orientation baked into the pixels, then update the manifest. `source` is archival metadata and is not rendered as a link. Leave unavailable metadata blank; use `group` to curate the location rail. Avoid changing IDs if you want to retain each image’s deterministic size.

The initial import contains **94 of the 129 photographs** reported by the live Unsplash profile on November 27, 2026. The other 35 could not be retrieved because the paginated feed presented an anti-bot challenge. The 188 local image variants total approximately 39 MB; visitors load only the responsive sizes near their viewport. There are no runtime requests or navigation links to Unsplash. Source URLs remain in the content manifest only as provenance.

Location names combine public metadata, visible landmark/sign identifications, and context-based inferences requested by Ramon. `docs/location-evidence.json` records the method, reasoning, confidence, and supporting sources. `locationMethod` and `locationConfidence` in the photo manifest distinguish new visual matches from sequence-based guesses. Upload dates are supporting context, not capture dates.

The latest review replaces broad country/island centers with museum, venue, street-intersection, and park anchors where the notes support them. Napa Valley, unspecified safari locations, several street details, the Seoul temple, and Formentera’s coast retain explicit uncertainty in their research records. Place-name confidence is separate from the accuracy of the camera’s estimated position.

## Implementation

`public/js/fotografia.js` measures layout on resize and view changes. Desktop prints span at least four of thirteen columns with deterministic positions; nearby prints reserve two horizontal columns where possible. `followingTop` in `fotografia-layout.js` solves separation at the same scroll position for both prints. It checks the endpoints where the preceding print’s bottom crosses the viewport, preserving the requested 64–120px gap without adding independent parallax extremes. Mobile uses the same separation calculation for its varied speeds. Neither uses per-index gap adjustments.

Caption heights are included after widths are set. Four desktop bands move at 84%, 68%, 94%, and 76% of native scroll speed. Phone and tablet prints drift upward at 118%, 126%, 120%, and 124% of native scroll speed. Each starts from zero offset, before entering the viewport or at scroll zero if already visible; the opening composition stays in place. Scrolling backward reverses the same motion directly, without a catch-up spring. All screen sizes use browser-owned scroll-driven CSS animations when available, with the same clamped geometry. Offscreen drift clamps only after a print clears the viewport by 200px. Phones and tablets are recognized by touch capability rather than width: browser-bar height changes do not rebuild geometry or cancel the entrance. With native scroll timelines, their scrolls schedule no gallery animation frames. Width/orientation changes still relayout. Browsers without scroll timelines keep the same relative image speeds through a cached JavaScript fallback, including phones and iPads. Scroll events share one animation frame, with no layout measurements or idle loop; only prints whose clamped drift changes get a transform update. The hidden location rail is not updated on touch screens. Desktop scroll frames still update the location rail. Location navigation and layout transitions invert the same motion formula to preserve their anchors.

Page development decodes nearby images first, then develops them over 2.4 seconds with a 200ms stagger. Introduction lines use a grain mask with a 140ms stagger; homepage lines use 220ms. Captions follow their own photograph after 1400ms, over 1000ms with the same 200ms stagger. Hover and scrolling preserve the entrance. Opening detail, changing layout, or leaving the page cleans up the active development. Temporary filters and styles are removed when it settles. Cached Back/Forward entrances recalculate layout before replaying the current treatment.

Page departures stagger from the farthest visible elements toward the clicked navigation link. The tapped Fotografia or Ramon Gilabert label fades last, including when longer photograph fades are still running. Entrance timing and reduced-motion navigation are unchanged.

Graphik comes from existing local font files; `site.css` supplies shared typography, layout, tokens, and guides. The site uses vanilla JavaScript, CSS, and Python’s standard library, with no framework or animation dependency. Cache versions are incremented on changed assets and their importing modules.

Run the interaction regressions from the repository root:

```sh
node tools/test_fotografia_motion.mjs
node tools/test_fotografia_layout.mjs
node tools/test_fotografia_scrolling.mjs
node tools/test_fotografia_links.mjs
node tools/test_page_transitions.mjs
node tools/test_photographic.mjs
```

These cover spring continuity, recorded physical/momentum wheel sequences, one-photo targets, zero-inertia release, vertical pull direction and reversal, closing tint, analytical spacing across viewport shapes, distinct photo/text staggering and exit easing, cached entrances, direct-photo initialization, ignored retired preferences, and reduced motion.

Photographs use the same temporary WebGL renderer in every browser, including direct photo arrivals. It preserves the original exposure, saturation, and tint curve in sRGB, with premultiplied alpha to avoid brightening translucent pixels in Safari. Text keeps its original small SVG grain mask. GPU resources are released on completion, cancellation, and detail close; unavailable contexts use the original SVG effect. The photograph stagger is 200ms. Captions start 1400ms after their own photograph, use the same 200ms stagger, and finish alongside it. Initial hiding never uses the normal caption opacity transition.
