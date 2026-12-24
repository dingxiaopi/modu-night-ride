#!/bin/sh
# Joins the rendered shots and the soundtrack: sh scripts/film/join.sh <frames folder> <output.mp4>
set -e
cd "$(dirname "$0")/../.."
D=$1; L="$D/list.txt"; : > "$L"
for n in open title rider bund side bridge chase pearl drop show1 show2 end; do echo "file '$n.mp4'" >> "$L"; done
node scripts/film/music.mjs "$D/music.wav"
ffmpeg -y -loglevel error -f concat -safe 0 -i "$L" -i "$D/music.wav" -c:v libx264 -preset slow -crf 20 -maxrate 16M -bufsize 32M -pix_fmt yuv420p \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -af "treble=g=4:f=5000,loudnorm=I=-14:TP=-2:LRA=9,aresample=48000" -c:a aac -b:a 256k -movflags +faststart -shortest "$2"
# A lighter copy for chat apps
ffmpeg -y -loglevel error -i "$2" -c:v libx264 -preset slow -crf 25 -maxrate 5M -bufsize 10M -r 30 -pix_fmt yuv420p -c:a aac -b:a 160k -movflags +faststart "${2%.mp4}-分享版.mp4"
