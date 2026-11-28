#!/bin/zsh
set -eu
cd -- "$(dirname -- "$0")"
printf '%s\n' 'Local portfolio preview' 'Home:    http://127.0.0.1:8080/' 'Gallery: http://127.0.0.1:8080/fotografia/' 'Keep this window open. Press Control-C to stop.'
exec python3 tools/serve.py --port 8080 --open
