#!/usr/bin/env python3
"""Local gallery and metadata catalog. Python standard library only."""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import shutil
import tempfile
import threading
import time
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public'
MANIFEST = PUBLIC / 'fotografia/photos.json'
STATE = ROOT / '.catalog-backups'
LOCK = threading.Lock()
GEO_LOCK = threading.Lock()
LAST_LOOKUP = 0
TEXT_FIELDS = {'location': 200, 'group': 100, 'camera': 160, 'lens': 200,
               'locationDescription': 2000, 'coordinateSource': 300}
FIELDS = set(TEXT_FIELDS) | {'latitude', 'longitude', 'coordinateAccuracy', 'metadataReviewed'}


def snapshot():
    raw = MANIFEST.read_bytes()
    return {'revision': hashlib.sha256(raw).hexdigest(), 'photos': json.loads(raw)}


def save_changes(payload):
    with LOCK:
        current = snapshot()
        if payload.get('revision') != current['revision']:
            raise RuntimeError('The metadata changed in another window. Reload before saving; your draft is still in this browser.')
        changes = payload.get('changes')
        if not isinstance(changes, list) or not 1 <= len(changes) <= len(current['photos']):
            raise ValueError('Choose at least one photograph to save.')
        photos = {photo['id']: photo for photo in current['photos']}
        seen = set()
        for change in changes:
            if not isinstance(change, dict) or change.get('id') not in photos or change['id'] in seen:
                raise ValueError('Unknown or repeated photograph.')
            seen.add(change['id'])
            if set(change) - FIELDS - {'id'}:
                raise ValueError('Unsupported metadata field.')
            photo = photos[change['id']]
            for key, value in change.items():
                if key == 'id':
                    continue
                if key in TEXT_FIELDS:
                    if not isinstance(value, str) or len(value) > TEXT_FIELDS[key]:
                        raise ValueError('Invalid ' + key + '.')
                    value = value.strip()
                elif key in ('latitude', 'longitude'):
                    bound = 90 if key == 'latitude' else 180
                    if value is not None and (type(value) not in (int, float) or not math.isfinite(value) or abs(value) > bound):
                        raise ValueError('Coordinates must be valid latitude and longitude.')
                elif key == 'coordinateAccuracy' and value not in ('approximate', 'exact'):
                    raise ValueError('Choose approximate or exact coordinates.')
                elif key == 'metadataReviewed' and type(value) is not bool:
                    raise ValueError('Invalid review status.')
                photo[key] = value
            if (photo.get('latitude') is None) != (photo.get('longitude') is None):
                raise ValueError('Enter both latitude and longitude, or clear both.')
            if 'location' in change:
                photo['locationMethod'] = 'user-confirmed'
                photo['locationConfidence'] = 'high'
        STATE.mkdir(exist_ok=True)
        shutil.copy2(MANIFEST, STATE / ('photos-' + time.strftime('%Y%m%d-%H%M%S') + '-' + str(time.time_ns()) + '.json'))
        raw = (json.dumps(current['photos'], ensure_ascii=False, indent=2, allow_nan=False) + '\n').encode()
        with tempfile.NamedTemporaryFile(dir=MANIFEST.parent, prefix='.photos-', delete=False) as file:
            temporary = Path(file.name)
            file.write(raw)
            file.flush()
            os.fsync(file.fileno())
        try:
            temporary.replace(MANIFEST)
        finally:
            temporary.unlink(missing_ok=True)
        return snapshot()


def geocode(query):
    """Explicit searches only. Cache results and serialize requests to <=1/sec."""
    global LAST_LOOKUP
    query = query.strip()
    if not 2 <= len(query) <= 300:
        raise ValueError('Enter a place or landmark to search.')
    STATE.mkdir(exist_ok=True)
    cache = STATE / ('place-' + hashlib.sha256(query.casefold().encode()).hexdigest() + '.json')
    with GEO_LOCK:
        if cache.exists():
            return json.loads(cache.read_text())
        time.sleep(max(0, 1.1 - (time.monotonic() - LAST_LOOKUP)))
        LAST_LOOKUP = time.monotonic()
        endpoint = os.environ.get('FOTOGRAFIA_GEOCODER', 'https://photon.komoot.io/api/')
        request = Request(endpoint + '?' + urlencode({'q': query, 'limit': 5, 'lang': 'en'}),
                          headers={'User-Agent': 'GilabertPhotoCatalog/1.0 (https://gilabert.design)'})
        with urlopen(request, timeout=18) as response:
            data = json.loads(response.read(1000000))
        results = []
        for feature in data.get('features', []):
            p = feature['properties']
            longitude, latitude = feature['geometry']['coordinates'][:2]
            names = list(dict.fromkeys(p.get(key) for key in ('name', 'city', 'state', 'country') if p.get(key)))
            results.append({'name': ', '.join(names), 'latitude': round(latitude, 6),
                            'longitude': round(longitude, 6), 'type': p.get('type', ''),
                            'source': 'https://www.openstreetmap.org/' + {'N': 'node', 'W': 'way', 'R': 'relation'}.get(p.get('osm_type'), 'node') + '/' + str(p.get('osm_id', ''))})
        cache.write_text(json.dumps(results, ensure_ascii=False))
        return results


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC), **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store' if not '/images/' in self.path else 'public, max-age=3600')
        self.send_header('X-Content-Type-Options', 'nosniff')
        super().end_headers()

    def trusted(self):
        expected = {'127.0.0.1:' + str(self.server.server_port), 'localhost:' + str(self.server.server_port)}
        host = self.headers.get('Host', '')
        origin = self.headers.get('Origin')
        return host in expected and (origin is None or origin in {'http://' + value for value in expected})

    def json_response(self, status, value):
        data = json.dumps(value, ensure_ascii=False, allow_nan=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if not self.trusted():
            return self.json_response(403, {'error': 'This catalog is available only on localhost.'})
        route = urlsplit(self.path)
        if route.path == '/catalog/api/photos':
            return self.json_response(200, snapshot())
        if route.path == '/catalog/api/places':
            try:
                query = parse_qs(route.query).get('q', [''])[0]
                return self.json_response(200, {'results': geocode(query)})
            except ValueError as error:
                return self.json_response(400, {'error': str(error)})
            except Exception:
                return self.json_response(502, {'error': 'Place search is unavailable. Your description can still be saved, or enter coordinates manually.'})
        assets = {'/catalog/': 'index.html', '/catalog/index.html': 'index.html',
                  '/catalog/catalog.css': 'catalog.css', '/catalog/catalog.js': 'catalog.js'}
        if route.path in assets:
            path = ROOT / 'tools/catalog' / assets[route.path]
            raw = path.read_bytes()
            self.send_response(200)
            self.send_header('Content-Type', self.guess_type(str(path)) + '; charset=utf-8')
            self.send_header('Content-Length', str(len(raw)))
            self.end_headers()
            return self.wfile.write(raw)
        if route.path.startswith('/catalog'):
            return self.send_error(404)
        super().do_GET()

    def do_POST(self):
        if not self.trusted() or self.headers.get('Content-Type', '').split(';')[0] != 'application/json':
            return self.json_response(403, {'error': 'Use the local catalog to save metadata.'})
        if urlsplit(self.path).path != '/catalog/api/photos':
            return self.send_error(404)
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if not 0 < size <= 524288:
                raise ValueError('Invalid request size.')
            payload = json.loads(self.rfile.read(size))
            if not isinstance(payload, dict):
                raise ValueError('Invalid request.')
            return self.json_response(200, save_changes(payload))
        except RuntimeError as error:
            return self.json_response(409, {'error': str(error)})
        except (ValueError, TypeError) as error:
            return self.json_response(400, {'error': str(error)})
        except OSError:
            return self.json_response(500, {'error': 'Could not save metadata. Your draft has been kept.'})


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8080)
    parser.add_argument('--open', action='store_true', dest='open_browser',
                        help='Open the homepage in the default browser.')
    args = parser.parse_args()
    server = ThreadingHTTPServer(('127.0.0.1', args.port), Handler)
    print('Gallery: http://127.0.0.1:' + str(args.port) + '/fotografia/', flush=True)
    print('Catalog: http://127.0.0.1:' + str(args.port) + '/catalog/', flush=True)
    if args.open_browser:
        opener = threading.Timer(0.25, webbrowser.open,
                                 args=('http://127.0.0.1:' + str(args.port) + '/',))
        opener.daemon = True
        opener.start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()
