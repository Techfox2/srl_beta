#!/bin/sh
# Rebuilds the league's advert in the phone feed: four shots of the game's own cars and helmet, rendered with Blender and cut to the speaker's words.
# PY: a Python with bpy, numpy, pillow, scipy, embreex, manifold3d and fonttools. CARS: a folder with stock.pkl, gt.pkl and formula.pkl from tools/cars/build.py; next to it a folder ppl with suit_medium_sit.npz from tools/people/suit.py. MH: see tools/people/all.sh. Takes about an hour and a half on four cores.
set -e; cd "$(dirname "$0")"; : "${CARS:?folder with the car pickles}"; PY="${PY:-python3}"; W="${WORK:-$(mktemp -d)}"; OUT="$(pwd)/../../src/client/assets/feed"; mkdir -p "$W/cut"
if [ -z "$SKIP_RENDER" ]; then for s in a b d c; do "$PY" advert.py "$CARS" "$W" "$s"; done; fi
# Shot, frames kept: the cuts fall on the words at 1.35, 2.6 and 4.55 seconds.
n=0; for q in "a 32" "b 30" "d 47" "c 62"; do set -- $q; i=0; while [ $i -lt "$2" ]; do cp "$W/$1$(printf %04d $i).png" "$W/cut/$(printf %04d $n).png"; i=$((i+1)); n=$((n+1)); done; done
ffmpeg -v error -y -framerate 24 -i "$W/cut/%04d.png" -vf "noise=alls=5:allf=t,format=yuv420p" -c:v libx264 -preset veryslow -crf 26 -profile:v high -level 3.1 -movflags +faststart -an "$OUT/ad.mp4"
"$PY" -c "import sys; from PIL import Image; Image.open(sys.argv[1]).convert('RGB').save(sys.argv[2], quality=82, method=6)" "$W/cut/$(printf %04d $((n-1))).png" "$OUT/ad.webp"
# Wren's laptop, photographed in the dark. SCREEN is a 16:10 picture of the page on it; laptop.py says how to take one.
if [ -n "$SCREEN" ]; then "$PY" laptop.py "$SCREEN" "$OUT/laptop.webp" 180; fi
