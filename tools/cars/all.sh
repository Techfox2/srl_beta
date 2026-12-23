#!/bin/sh
# Rebuilds every car model, four at a time. PY: a Python with numpy, scipy, shapely, manifold3d, embreex, fonttools and brotli.
cd "$(dirname "$0")" && node --experimental-strip-types --no-warnings specs.mjs && OUT=../../src/client/assets/cars && printf '%s\n' ${*:-gt proto stock cup volt formula formula_oval kart safety} | xargs -P 4 -I{} "${PY:-python3}" pack.py "$OUT" {}
