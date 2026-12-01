#!/usr/bin/env python3
"""Export the shared gallery as the standalone gilabert.photography site."""
import argparse
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = 'https://gilabert.photography'


def standalone_text(text):
    # Preserve all gallery behavior; only adapt the hosting root and identity.
    text = text.replace('https://gilabert.design', ORIGIN)
    text = text.replace(r'^\/fotografia(?:\/|\/index\.html)?$', r'^\/(?:index\.html)?$')
    text = text.replace(r'\/fotografia\/', r'\/')
    text = text.replace('/fotografia/', '/')
    text = text.replace("<a class='home-return' href='../' data-page-link>Ramon Gilabert</a>",
                        "<a class='home-return' href='https://gilabert.design/' target='_blank' rel='noopener noreferrer'>Ramon Gilabert</a>")
    return text


def export(destination):
    destination = Path(destination).resolve()
    if destination == ROOT or destination in ROOT.parents or ROOT in destination.parents:
        raise ValueError('Export into a separate repository, outside the source checkout.')
    output = destination / 'public'
    if output.exists():
        shutil.rmtree(output)
    shutil.copytree(ROOT / 'public/fotografia', output)
    for folder in ('css', 'js', 'fonts'):
        shutil.copytree(ROOT / 'public' / folder, output / folder, dirs_exist_ok=True)
    # The photography site has no portfolio homepage or its entry script.
    for relative in ('css/index.css', 'js/main.js'):
        (output / relative).unlink(missing_ok=True)
    shutil.copytree(ROOT / 'public/images/general', output / 'images/general', dirs_exist_ok=True)
    for name in ('404.html', 'favicon.ico', 'favicon-32.png', 'apple-touch-icon.png'):
        source = ROOT / 'public' / name
        if source.exists():
            shutil.copy2(source, output / name)
    for path in output.rglob('*'):
        if path.suffix in ('.html', '.js', '.css'):
            path.write_text(standalone_text(path.read_text(encoding='utf-8')), encoding='utf-8')
    (output / 'CNAME').write_text('gilabert.photography\n', encoding='utf-8')
    print('Exported the standalone photography site to ' + str(output))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--destination', required=True, type=Path, help='Separate photography repository checkout')
    export(parser.parse_args().destination)
