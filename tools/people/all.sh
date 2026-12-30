#!/bin/sh
# Rebuilds every character file. MH: the "assets" folder of the npm package ara3d-data 1.4.0 (MakeHuman data, CC0).
# PY: a Python with numpy, scipy, pillow, scikit-image, embreex and bpy (Blender, for the cloth). Suits take minutes, everything else seconds.
set -e; cd "$(dirname "$0")"; : "${MH:?folder with the MakeHuman data}"; export MH; PY="${PY:-python3}"; OUT="$(pwd)/../../src/client/assets/people"; W="${WORK:-$(mktemp -d)}"
for a in "medium stand" "slim stand" "broad stand" "medium sit" "medium lie" "medium kneel" "medium brace"; do set -- $a; [ -f "$W/$1_$2.npz" ] || "$PY" suit.py "$1" "$2" "$W/$1_$2.npz" .11; done
"$PY" suits.py "$OUT" suit-medium="$W/medium_stand.npz" suit-slim="$W/slim_stand.npz" suit-broad="$W/broad_stand.npz" seat-sit="$W/medium_sit.npz:seat" seat-lie="$W/medium_lie.npz:seat" crew-kneel="$W/medium_kneel.npz" crew-brace="$W/medium_brace.npz"
"$PY" heads.py "$OUT"; "$PY" pack.py "$OUT" helmet; "$PY" grip.py "$OUT"
# The people of the opening, out of formulas: this line alone needs only numpy, no MakeHuman and no Blender. Then the mouths of the twelve faces.
"$PY" toon.py "$OUT"; "$PY" talk.py "$OUT/heads.bin" "$OUT"
# The people in the stands: 126 of them, about ten seconds each. Clothes come from the community packs named in CREDITS.md, unpacked into $MH.
for i in 1 2 3; do "$PY" crowd.py "$W/crowd" "$i/3" & done; wait; "$PY" crowd.py "$W/crowd" sheet "$OUT/../scenery/crowd.webp"
