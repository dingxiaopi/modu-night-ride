#!/bin/sh
# Cuts the rendered shots together, picture only: sh scripts/film/join.sh <frames folder> <output.mp4> [shot names in order; default: all of film.js]
set -e
cd "$(dirname "$0")/../.."
D=$1; L="$D/list.txt"; : > "$L"; C="${2%.mp4}-分镜头"; mkdir -p "$C"; i=1
O=$2; shift 2; [ $# -gt 0 ] || set -- $(grep -oE '^  [a-z]+: \{ secs' scripts/film/film.js | sed 's/[^a-z ].*//')
for n in "$@"; do
  echo "file '$n.mp4'" >> "$L"; cp "$D/$n.mp4" "$C/$(printf %02d $i)-$n.mp4"; i=$((i + 1))
done
ffmpeg -y -loglevel error -f concat -safe 0 -i "$L" -an -c:v libx264 -preset slow -crf 17 -maxrate 30M -bufsize 60M -pix_fmt yuv420p \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -movflags +faststart "$O"
