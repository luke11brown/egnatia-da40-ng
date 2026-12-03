#!/usr/bin/env bash
# Render every layer of the Slovenian VFR chart PDF at 300 dpi and cut each into tiles.
# Usage: scripts/vfr_layers.sh <chart front PDF> <work dir> <python with pikepdf+Pillow>
# Airspace (Zračni prostori) is drawn with a Multiply blend, so it cannot be a normal overlay:
# it is burnt into a second version of the base map. The other layers are normal overlays.
set -euo pipefail
PDF=$1; WORK=$2; PY=$3; OUT=public/vfr/si-2026
mkdir -p "$WORK"
run() { taskset -c 0,1 nice -n 19 "$@"; }
layer() { # <name> <layers on, |-separated> <alpha?>
  "$PY" scripts/vfr_layer_pdf.py "$PDF" "$WORK/$1.pdf" "$2"
  if [ "$3" = alpha ]; then run pdftocairo -png -transp -r 300 -singlefile "$WORK/$1.pdf" "$WORK/$1"
  else run pdftocairo -png -r 300 -singlefile "$WORK/$1.pdf" "$WORK/$1"; fi
  rm -rf "$OUT/$1"
  run "$PY" scripts/vfr_tiles.py "$WORK/$1.png" "$OUT/$1" $([ "$3" = alpha ] && echo --alpha) | tail -1
  rm -f "$WORK/$1.png"
}
layer base 'Podlaga' opaque
layer base-airspace 'Podlaga|Zračni prostori' opaque
layer aerodromes 'Letališča' alpha
layer routes 'VFR rute' alpha
layer other 'Ostala letalska vsebina' alpha
layer frame 'okvir' alpha
echo ALL DONE
