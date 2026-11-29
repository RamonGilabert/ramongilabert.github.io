# Ramon Gilabert

A static portfolio and photography gallery built with HTML, CSS, and JavaScript.
Includes 94 photographs, responsive local images, Graphik, and numbered photo URLs.
No dependency installation or build step is needed.

## Local preview

Double-click `Launch-Preview.command` in Finder, or run from this folder:

```sh
python3 tools/serve.py --port 8080
```

- Homepage: <http://127.0.0.1:8080/>
- Photography: <http://127.0.0.1:8080/fotografia/>
- Metadata editor: <http://127.0.0.1:8080/catalog/>

The server binds only to this computer. The editor saves changes to
`public/fotografia/photos.json` and keeps backups in `.catalog-backups/`.
Keep the Terminal window open while reviewing; press Control-C to stop.

## Files

- `public/` contains the website and its required assets.
- `tools/` contains the local catalog, server, route generator, and tests.
- `docs/location-evidence.json` preserves the photo-location research.
- `FOTOGRAFIA.md` documents the gallery, controls, and content workflow.
- `HANDOFF.md` records the accepted behavior and deployment requirements.

## Checks

```sh
node tools/test_fotografia_motion.mjs
node tools/test_fotografia_detail.mjs
node tools/test_fotografia_layout.mjs
node tools/test_fotografia_links.mjs
node tools/test_page_transitions.mjs
node tools/test_photographic.mjs
python3 -m unittest discover -s tools -p 'test_catalog.py'
python3 tools/generate_photo_routes.py --check
git diff --check
```

After changing the gallery template or adding photographs, run
`python3 tools/generate_photo_routes.py` to update the numbered pages.

## Publication

Publish the **contents of `public/` as the web root**. Keep `tools/`, `docs/`,
Git metadata, backups, and handoff documents outside the published artifact.
The `Publish portfolio` GitHub Actions workflow publishes `public/` after a push
to `master`. In repository Settings → Pages, select **GitHub Actions** as the
source. Numbered photo pages are checked before deployment.

Publish requested Fotografia changes to gilabert.design automatically after the checks pass.
Ramon authorized this workflow on November 29, 2026.
