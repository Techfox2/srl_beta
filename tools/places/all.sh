#!/bin/sh
# Open map data to circuits and scenery. sh all.sh [circuits]. PY: the Python to use.
set -e; cd "$(dirname "$0")"; PY=${PY:-venv/bin/python}; N="node --experimental-strip-types --no-warnings game.ts"
$PY make.py "$@"; $PY export.py
# The speeds depend on the heights and the heights on the speeds: twice is enough.
$N speeds "$@"; $PY make.py "$@"; $PY export.py; $N walls "$@"
$PY overture.py "$@"; $PY place.py "$@"
