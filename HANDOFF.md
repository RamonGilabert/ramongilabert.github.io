# Portfolio handoff

## Start here

This is Ramon Gilabert’s accepted local portfolio baseline, prepared for another AI to publish and continue iterating. After testing the latest physical trackpad behavior, the user said it “works” and is “pretty solid.” Preserve that accepted motion and design while preparing deployment. Do not restart the design or replace the interaction model.

This delivery is a local package with local commits, not a publication. Nothing from this work has been pushed. Use the accompanying package instructions and Git history to identify the delivered commits; this guide intentionally does not pin a final commit hash.

The maintained site source is **`public/`**. It is a static site using vanilla HTML, CSS, and JavaScript, plus Python tools. No framework, dependency installation, bundler, or build step is needed. The older `source/` project and Gulp instructions in the historical README are not the current workflow; running that build could overwrite the maintained pages.

Read `FOTOGRAFIA.md` for detailed behavior and metadata conventions. The current shared asset cache version is `v=45`. The local review revision fixes the compact homepage and page-entrance defaults, reduces the photo stagger to 200ms, and corrects Safari compositing and caption arrival. At packaging, all four Node suites, six Python catalog tests, and 94 generated-route checks passed.

## Run and validate locally

From the repository root:

```sh
python3 tools/serve.py --port 8080
```

Open these routes:

- Homepage: `http://127.0.0.1:8080/`
- Gallery: `http://127.0.0.1:8080/fotografia/`
- Direct photograph: `http://127.0.0.1:8080/fotografia/1`
- Local metadata editor: `http://127.0.0.1:8080/catalog/`

The server binds to loopback. The catalog and its write API are local tools, not content to deploy. Serving only `public/` with a generic static server will not provide the catalog API.

Run the checks with Node and Python available:

```sh
node tools/test_fotografia_motion.mjs
node tools/test_fotografia_layout.mjs
node tools/test_fotografia_links.mjs
node tools/test_page_transitions.mjs
python3 -m unittest discover -s tools -p 'test_catalog.py'
python3 tools/generate_photo_routes.py --check
git diff --check
```

After changing the gallery HTML template, cache references, or photo manifest, regenerate the static photo routes:

```sh
python3 tools/generate_photo_routes.py
python3 tools/generate_photo_routes.py --check
```

These routes are real `public/fotografia/<number>/index.html` documents with a `/fotografia/` base URL. Preserve photo numbers when reordering; the generator assigns numbers to new entries and checks uniqueness. Do not replace direct routes with a generic 404 workaround.

## File map

| File or directory | Responsibility |
| --- | --- |
| `public/index.html`, `public/css/index.css`, `public/js/main.js` | Homepage content, arrangements, and arrival integration |
| `public/fotografia/index.html`, `public/css/fotografia.css` | Gallery template, detail dialog, and gallery styling |
| `public/js/fotografia.js` | Manifest loading, gallery layout, parallax, metadata, and development |
| `public/js/fotografia-detail.js` | Detail lifecycle, input ownership, spring rendering, focus, and closing |
| `public/js/fotografia-motion.js` | Pure spring, swipe, wheel-phase, tint, and layout math |
| `public/js/fotografia-layout.js` | Gallery geometry and spacing calculations |
| `public/js/fotografia-links.js` | Photo URLs, history, and saved gallery scroll position |
| `public/js/page-transitions.js` | Actual DOM departure/arrival fades and history entrances |
| `public/js/site-head.js`, `public/js/site.js`, `public/css/site.css` | Early preferences, shortcuts, shared typography, and controls |
| `public/js/photographic.js` | Photographic exposure and red development tint |
| `public/js/contact.js` | Existing Contact behavior and encoded address |
| `public/fotografia/photos.json`, `images/` beneath that directory | Photo manifest and local responsive WebP files |
| `docs/location-evidence.json` | Coordinate research, confidence, and equipment inferences |
| `public/fonts/` | Existing local Graphik fonts and font notes |
| `tools/catalog/`, `tools/serve.py`, `.catalog-backups/` | Local metadata editing, server, and saved manifest backups |
| `tools/generate_photo_routes.py`, `tools/test_*` | Static route generation and regression checks |

## Preserve the accepted presentation

- Keep the paper background, local Graphik typography, restrained gray text, generous spacing, and thirteen-column desktop grid. Images retain their original aspect ratios; do not crop them.
- Homepage labels are exactly **Ramon Gilabert**, **Interaction Designer**, **Fotografia**, and **Contact**. The homepage uses the fixed compact four-line arrangement. Preserve the existing Contact address and subject.
- The gallery introduction is exactly: “Time is continuous and can't be revisited. Unless frozen by a picture. From travels and experiences, here's my attempt at freezing time.”
- The linked **Ramon Gilabert** credit follows that introduction on the next line, aligned to its left edge and line height. It is gray at rest, darkens on hover/focus, and has no leading dash. Preserve the 112px desktop / 92px mobile top inset.
- Preserve the compact four-line homepage, gallery/masonry views, and five mobile layouts. The homepage layout shortcut and saved layout preferences are retired. Mobile defaults to Varied; gallery metadata defaults to place names.
- Page-entrance development is the fixed default, using the existing 2.4-second photographic reveal with a 200ms stagger. Gallery clicks scale from the thumbnail; direct photo links retain lightbox development. The `d` toggle and its saved preference are retired. Red development tint starts off. Development remains attached to the opening photograph when browsing; neighbors are fully developed.
- Preserve actual DOM page fades and their existing easing/staggers. The earlier native cross-document named view transitions caused text scaling/flicker and are not the accepted approach.
- Hover follows native pointer/focus state with the existing color transition. Do not add dwell timers, hover locks, or delayed reactivation. Pointer-opened detail restores focus to the gallery; keyboard-opened detail restores the selected print.

Active shortcuts: `k` reference, `9` reload from top, `r` tint, `0` guides, `g` gallery/grid, `l` metadata, `2` mobile layout, `b` detail background, arrows browse, Escape closes. The old `d`, `3`, `1`, `h`, `f`, `t`, and `m` experiments and preferences are retired; do not restore them.

## Preserve the accepted motion ownership

- **One critically damped 16/s spring owns horizontal motion by default.** It writes the actual stage scroll position with snapping disabled. Touch/mouse drags directly follow the pointer; release and arrows retarget this spring. Preserve current position and the bounded existing velocity on retargeting.
- On browsers exposing a boolean `WheelEvent.momentum`, `false` samples are physical movement and retarget the spring. The first `true` event releases to the current or one neighboring photo using physical travel and velocity. Consume subsequent inertial events instead of advancing again.
- A new physical phase interrupts immediately, even during the previous landing. Measure displacement from the currently displayed position while choosing the next target relative to the previous intended index. Keep those two values distinct.
- Keep one neighboring target maximum per physical swipe and bounded live travel. Short, fast flicks use velocity as well as distance; do not require dragging a large fraction of the screen. Recorded short flicks and repeated phase transitions are covered by the motion tests.
- The 180ms idle completion exists for a physical stroke that produces no inertia; it releases using distance alone. It must never gate fresh input or become a navigation cooldown. Do not replace real momentum phases with acceleration/decay guesses.
- Native horizontal scrolling with mandatory snapping is a fallback only when the momentum flag is unavailable. Native and spring ownership are exclusive: native scroll events must not overwrite spring state. Older-browser fallback travel is browser-dependent and does not carry the same one-photo-per-phase guarantee.
- Keep stable slots for all 94 photographs, with at most five populated image panels nearby. Preserve decoded nodes while retained. Do not create a second transform-based horizontal carousel beside the stage.
- Vertical dismissal, shade, scale, exposure, and captions retain their existing springs. Small vertical pulls return; deliberate pulls dismiss. Gesture dismissal can be interrupted; explicit Close, Escape, background taps, and history closure finish without being reopened by an inertial tail.
- Remove the page scroll lock as soon as the dialog closes. Consume only the old wheel tail afterward; a fresh physical event releases that guard immediately. Do not leave the page locked until a timer expires.
- Caption text changes while invisible and fades in as the photograph settles. Keep source-image handoff and caption timing coordinated; avoid adding waits to conceal lifecycle bugs.

Do not change the accepted spring frequency, exposure timing, stagger, or input model during packaging/deployment. Further interaction changes need a concrete user request or reproduced defect, a focused regression check, and physical-device review. Synthetic wheel events and responsive emulation do not establish physical trackpad/iPhone behavior.

## Content and catalog limits

The local set contains **94 of 129 photographs** reported by the Unsplash profile during the November 27, 2026 import. The remaining 35 were blocked by the paginated feed’s anti-bot challenge; do not claim the collection is complete. All 188 responsive WebP variants are local, approximately 39 MB total. There are no runtime Unsplash requests or navigation links; source URLs in the manifest are provenance only.

Coordinates are researched place estimates, not recovered camera GPS. Preserve `coordinateAccuracy`, confidence, uncertainty, source, and evidence fields. Some locations and equipment assignments remain documented inferences. Consult `location-evidence.json` and the catalog notes before “correcting” them; do not invent unavailable aperture values or exact lens generations.

The catalog supports bulk edits, explicit approximate-coordinate search, atomic saves, backup preservation, and stale-edit rejection. Its metadata API and backups must remain outside the deployed artifact. New photos need manifest entries, local variants, and route generation; preserve existing IDs and numbers.

## Publication handoff — inspect before changing anything

The intended personal site is **`https://gilabert.design/`**, with the gallery at **`/fotografia/`**. The local origin is `https://github.com/RamonGilabert/ramongilabert.github.io.git`.

Earlier inspection reported GitHub Pages publishing from **`master` / repository root**, with no `CNAME` configured. Treat that as historical evidence, not current deployment truth. The maintained website now lives in `public/`; publishing the repository root unchanged would not publish the correct homepage. Domain DNS is managed through **Hover** and must be inspected before modification.

The receiving agent should:

1. Read the package instructions and delivered Git history; inspect `git status`, the current branch, and `git remote -v`. Compare remote history before updating it. Preserve the local accepted commits.
2. Inspect the current personal repository’s Pages settings, workflows, latest deployment, and custom-domain configuration. Check current DNS at Hover and current DNS resolution for the apex and `www`; preserve unrelated records, including mail records.
3. Configure or correct a GitHub Pages Actions workflow that publishes **only the contents of `public/` as the artifact root**, or use an equivalent Pages configuration that explicitly serves that directory. Verify the currently supported official Pages Actions and required permissions before writing the workflow. Do not deploy the catalog, backups, source tooling, or repository metadata.
4. Reconcile the Pages custom domain and DNS for `gilabert.design` using current GitHub and Hover instructions. Add any required domain file inside the published artifact, not merely beside `public/`. Verify TLS and the intended apex/`www` redirect after DNS propagation.
5. Run the local checks and the usability checks below, then publish from the user’s own authorized personal environment. Verify the resulting deployed files and routes; do not infer successful publication from a push alone.

An earlier remote push was blocked by the execution environment’s corporate **PushPatrol** with **`permission_missing`**. This was not a request to move the portfolio into a work repository. Do not request a corporate repository, bypass that control, or retry through an alternative transport to evade it. Publication was deliberately handed to the user’s own agent/environment. This package itself performs no push, DNS change, or deployment.

## Usability and release checks

- [ ] Serve `public/` as `/`; verify homepage, gallery, fonts, and local images without console/network failures.
- [ ] Follow Fotografia and Ramon links in both directions; test browser Back/Forward and restored gallery position without text resizing or flashes.
- [ ] Open a photo, browse, close, and immediately scroll the gallery. Check red hover, source-image handoff, caption arrival, and keyboard focus.
- [ ] Test several rapid physical trackpad flicks, short fast flicks, reversal during landing, and arrows during wheel input. Each supported physical phase selects at most one neighbor and no input waits for a cooldown.
- [ ] Test touch and mouse horizontal dragging, downward dismissal, interruption, first/last photo bounds, and resize during navigation.
- [ ] Open `/fotografia/1` directly, navigate to another numbered URL, reload it, and close. Back closes detail and Forward reopens it. Verify trailing slashes and opening a photo link in a new tab.
- [ ] Check mobile layouts, masonry toggling, reserved caption space, location navigation, and reduced motion. Confirm shortcuts do not interfere with editable controls.
- [ ] Confirm only `public/` is deployed, all generated routes match the template, and shared cache references stay synchronized.
- [ ] On the real domain, verify HTTPS, canonical/Open Graph URLs, redirects, direct photo routes, and asset MIME types after deployment.

The user physically accepted the current local trackpad motion. Physical iPhone behavior, Safari/Firefox fallback behavior, and final hosting/DNS deployment remain unverified release checks. Do not describe responsive-browser emulation or the pure math tests as coverage of those environments.

Photographs use the same temporary WebGL renderer in every browser, including direct photo arrivals. It preserves the original exposure, saturation, and tint curve in sRGB, with premultiplied alpha to avoid brightening translucent pixels in Safari. Text keeps its original small SVG grain mask. GPU resources are released on completion, cancellation, and detail close; unavailable contexts use the original SVG effect. The photograph stagger is 200ms. Captions start 1400ms after their own photograph, use the same 200ms stagger, and finish alongside it. Initial hiding never uses the normal caption opacity transition.

Local review verification: the original SVG and corrected WebGL reveal were compared side by side in Safari 18.6 and Chrome 157. A full gallery refresh was sampled for 198 frames in Chrome: captions stayed hidden until their delayed reveal, no opacity transition flashed, and all temporary canvases were released. Early close on a direct photo route released its canvas and filter resources. Physical Safari smoothness still needs Ramon’s visual review. Ramon approved pushing this version to production for mobile testing on November 28, 2026. The Pages workflow is prepared; the terminal currently cannot resolve github.com, so the actual push and deployment are still pending.


## Latest interaction direction — November 29, 2026

Ramon explicitly requests that titles follow the returning photo again. The gallery caption translates with its rendered bottom-left edge without scaling the text; lightbox metadata follows a held pull and cancelled pull recovery. Mobile movement keeps direct one-to-one finger tracking, responds earlier in scale while retaining the original delayed backdrop reveal, and lands position and scale with one matching, lightly underdamped pace. Preserve the existing carousel destination preparation and immediate retap handling.

Ramon explicitly authorized automatic publication of all future changes to this site to GitHub and production: “Publish automatically all the timr.” Run relevant checks and publish completed edits without asking again, while respecting any tool-enforced approval requirements.

The controller regression includes real diagonal releases at 30/60/120 Hz. Physical iPhone feel still requires the user's on-device review; do not equate these checks with a physical-device test.

Touch opening keeps the photo at 20/s with .81 damping; the cover now runs at 22/s during opening to fade the grid out slightly sooner. Preserve the separate dismissal curve: full cover through 8% of viewport pull, then the original .62 span. The earlier coarse-pointer reveal was rejected on iPad; do not reintroduce it when tuning image weight.

Touch pull opacity, shrink, text fade and dismissal threshold normalize distance against the measured long viewport dimension (max(width, height)), so rotating the same screen cannot amplify the same physical movement. Preserve opacity velocity on release and the existing closing backdrop spring; do not add a timed delay. The mobile return uses 14/s with .84 damping for slightly less tension and braking. The release velocity cap also uses the long viewport dimension so landscape does not cut off a quick flick earlier. A stationary press keeps detail text visible; only an established gesture axis starts its fade. Photo opening remains 20/.81; only its backdrop clears sooner.

Release velocity uses up to 80ms of active movement. A recorded quiet cluster (at least 20ms within a total two-pixel span) before a new flick must not dilute its speed; pauses after the flick still reduce release velocity. Do not invent momentum or a motion-start time when no movement was sampled. The return regression exercises actual gesture, dismissal and rendering against a thumbnail above the image, including rotated iPad frames.

Sharing previews are static HTML metadata as well as live browser metadata. Each permanent photo URL uses its own original photograph at `/fotografia/share/<id>.jpg`; `/fotografia/` uses the two-photo grid preview. The homepage sharing image is restored from the previous site. Preserve the SVG favicon plus ICO, PNG, Apple touch and Safari mask declarations. After adding photos, run `node tools/generate_share_assets.mjs` (requires Sharp), then `python3 tools/generate_photo_routes.py`. Both metadata test suites run in Pages CI. The export preserves photograph aspect ratios and uses the existing gallery grid for its overview.

Reopening refreshes `image.decode()` even for a cached image, while keeping the thumbnail visible until readiness resolves. A promise resolved before the previous dismissal does not guarantee that a detached image is still decoded for its next paint. Keep the bounded cache, image nodes, and successful fallback URLs; obsolete decode failures must not change the source or evict a newer request. The gallery-to-detail handoff runs after the replacement's geometry and visibility are written in the same render. These guards address readiness and ordering without changing springs, fades, or adding a timer. Ramon subsequently reported that the visible flicker still occurred when scrolling and then tapping, including on the first opening; do not treat the cached-decode guard as a verified resolution of that device-level issue.

Opening after a scroll uses the same current-scroll gallery measurement as dismissal, sampled after decoding and press-state transfer. Native scroll timelines can expose a stale DOM rectangle; use cached layout plus current scroll for their vertical position. The JS parallax fallback flushes a pending draw before measurement. Measuring an opening never scrolls or recenters the page. On touch-only devices the spring-owned lightbox stage uses hidden overflow so its programmatic scroll offset is painted with the image; the existing native wheel fallback enables auto overflow and scroll snapping. Fine-pointer devices keep auto overflow from the start, including when coarse input is also available, so the first native wheel event still targets the original scroll container. Preserve the same scrollLeft carousel, opening and return springs, and gallery parallax. Controller checks cover first opening after a scroll and movement during decoding; they do not establish physical Safari compositor behavior.


## Vertical-scroll opening and ProMotion — December 6, 2026

Ramon reports the flash when vertically scrolling the gallery and then tapping a thumbnail. A normal thumbnail opening now mounts its selected decoded bitmap directly in the absolute dialog, outside the horizontal scroll container. The opening therefore does not depend on that container's asynchronous scrollLeft paint. The same node returns to its stable slot once the opening spring has settled, or immediately when horizontal browsing starts. Dismissal still uses the existing lifted return layer. Scrollbar buttons become transparent without changing their display or geometry. Tests model a stale painted scroll offset for first opening, reopening, and a different photo; physical Safari compositor behavior remains unverified here.

Opening and return transforms use sampled Web Animations spring trajectories via fotografia-compositor.js. The existing analytic springs remain authoritative for input and lifecycle. Compositor trajectories preserve damping, targets, and release velocities, sample at 120 Hz, and cancel on direct input, reparenting, reduced motion, or page departure. This enables high refresh rate transform presentation on supporting displays; it does not force Safari's JavaScript rAF, direct dragging, native carousel, or shader exposure to 120 fps. Device power policy still controls presentation rate. Native scroll timelines continue to own gallery parallax. Run tools/test_fotografia_compositor.mjs with the existing suites. Shared gallery entry/CSS/detail cache version is now 99.


### Follow-up: surrounding-photo white flash and text synchronization

Ramon clarified that the untapped gallery photographs briefly disappear/flash white after vertically scrolling and tapping. The selected image stays stable. Opening no longer toggles inherited `inert` styles across the gallery. A dedicated modal guard saves/restores background `aria-hidden`, keeps focus in the dialog, and captures outside activation/panning only while active. All listeners and accessibility changes release at committed dismissal so the page immediately accepts another scroll or tap. The modal guard tests reject any background inert/style write. This removes a concrete gallery-wide style invalidation trigger; physical iPhone confirmation is still required.

Returning gallery captions and the lightbox detail text now use compositor trajectories sampled from the same spring states and timestamp as the photograph. Tests compare their positions at intermediate 120 Hz frames and verify cancellation/restoration on interruption, reopening, and completion. The existing caption reveal timing is preserved. Gallery JS/detail cache version is 100; unchanged CSS remains 99.

Safari 26.2 supports inherited scrollbar-color. The gallery stylesheet now permanently resets it to auto on body so the existing root-only lightbox scrollbar color does not propagate into every photo and nested scroll layer. The viewport still uses the root color and stays hidden during detail. CSS cache version is now 100.


## iOS gallery page painting — December 7, 2026

Ramon confirms that the surrounding photos still flash white in mobile Safari after the prior opening-layer, modality, and scrollbar patches. Those changes did not resolve his device report. The iOS gallery now chooses ordinary page painting once at startup: figures use absolute left/top, the introduction uses relative top, and its gallery scroll timelines/3D transforms are disabled. The existing passive scroll callback paints the same cached parallax geometry in one requested frame. The mode never toggles on a tap. iPhone/iPad/iPod and desktop-mode iPad detection lives in usesPagePaint(); other platforms retain native scroll timelines.

This changes gallery rendering only. Page scrolling remains native; the small extra parallax drift follows JavaScript frame scheduling. Detail opening/return and caption compositor animations retain their high refresh rate path. Layout, spacing, photo sizes, drift speeds, exposure and gesture timing are unchanged. Repeated intro layouts measure its natural position before restoring relative top. Gallery/contact-sheet transitions apply only delta transforms to already-positioned iOS figures and remove those temporary effects when finished. Tests cover startup selection, no persistent gallery transforms, pending scroll-to-tap geometry, repeated layout, and both directions of view changes. Physical mobile Safari confirmation remains necessary; engine tests cannot establish that an iPhone compositor flash is gone. Gallery entry cache is 101; layout module 77; detail and CSS stay 100.


## Opening prepaint and restored native scrolling — December 7, 2026

Ramon still observes the surrounding photos disappearing, reappearing, then fading out, and reports choppy scrolling after the iOS page-paint fallback. That fallback did not solve the report and is reverted: the gallery again uses native scroll timelines where supported, including iOS. The prior non-iOS JS fallback and all earlier lightbox fixes remain.

An instrumented WebKit first opening exposed a concrete ordering defect: dialog.open became true and focus forced layout while the background still had its default opacity of one; render then reset it to zero before the ordinary opening fade. The backdrop now defaults to zero in CSS, and presentDialog stages its actual spring opacity plus track/control opacity before opening. Focus and modal isolation occur only after the initial photo render; resumed dismissals preserve their current shade and regain isolation without a second focus. No artificial frame delay or animation duration changes were introduced. Regression checks cover fresh, reduced-motion, interrupted and resumed openings; physical Safari's intermittent flash remains unverified. Gallery entry, CSS and detail cache versions are 102; the restored layout module is 76.
