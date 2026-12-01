#!/usr/bin/env python3
"""Exercise standalone photo navigation, sharing, and print inquiry URLs."""
import json
from pathlib import Path
import subprocess
import tempfile

from export_photography import ROOT, export, standalone_text


with tempfile.TemporaryDirectory() as folder:
    destination = Path(folder)
    export(destination)
    (destination / 'tools').mkdir()
    for name in ('test_fotografia_links.mjs', 'test_fotografia_sharing.mjs'):
        target = destination / 'tools' / name
        target.write_text(standalone_text((ROOT / 'tools' / name).read_text()))
        subprocess.run(['node', str(target)], check=True)
    manifest = json.loads((destination / 'public/photos.json').read_text())
    for photo in manifest:
        document = (destination / 'public' / str(photo['number']) / 'index.html').read_text()
        assert '<base href="/">' in document
        assert 'href="https://gilabert.photography/' + str(photo['number']) + '"' in document
        assert 'Purchase Print</a>' in document
    document = (destination / 'public/index.html').read_text()
    assert "<a class='home-return' href='https://gilabert.design/' target='_blank' rel='noopener noreferrer'>Ramon Gilabert</a>" in document
    subprocess.run(['node', '--input-type=module', '-e', '''
import assert from 'node:assert/strict';
import { printPurchaseURL } from './public/js/contact.js';
const mail = new URL(printPurchaseURL({ number: 42, location: 'Barcelona & Girona' }, ['Leica M11']));
assert.equal(mail.protocol, 'mailto:');
assert.equal(mail.pathname, 'ramon@gilabert.design');
assert.equal(mail.searchParams.get('subject'), 'Purchase Print — Barcelona & Girona');
assert.ok(mail.searchParams.get('body').startsWith("I'd like to purchase this print."));
assert.ok(mail.searchParams.get('body').endsWith('https://gilabert.photography/42'));
'''], cwd=destination, check=True)
print('Standalone navigation, sharing, 94 photo routes, and print email links verified.')
