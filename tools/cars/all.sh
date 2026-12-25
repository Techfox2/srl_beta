#!/bin/sh
# Rebuilds every car model, four at a time. PY: a Python with numpy, scipy, shapely, manifold3d, embreex, fonttools and brotli.
cd "$(dirname "$0")" && node --experimental-strip-types --no-warnings specs.mjs && OUT="${OUT:-../../src/client/assets/cars}" && printf '%s\n' ${*:-gt gt_b gt_c proto proto_b proto_c stock stock_b stock_c cup volt formula formula_oval kart safety shadow zenith zenith_b zenith_c} | xargs -P 4 -I{} "${PY:-python3}" pack.py "$OUT" {}
