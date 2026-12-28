#!/bin/bash
# Builds the vehicle models in Blender (data/vehicles, data/city) and compresses them into what the game downloads (public/vehicles, public/city).
set -e
cd "$(dirname "$0")/.."
BLENDER=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}
mkdir -p data/vehicles public/vehicles data/city public/city
for n in ${@:-bus trolley dingding scooter bike bund lilong washing liner barge}; do
  from=vehicles; to=vehicles; case $n in bund|lilong|washing) from=bund; to=city;; esac; case $n in liner|barge) from=ships;; esac
  "$BLENDER" -b -P "scripts/$from/build-$n.py" -- "data/$to/$n.glb" 2>&1 | grep -E "triangles|Error|error|Traceback|line|bake" || true
  npx --yes @gltf-transform/cli@4.5.1 optimize "data/$to/$n.glb" "public/$to/$n.glb" --compress meshopt --flatten false --join false --instance false --palette false --simplify false --weld true --prune false >/dev/null
done
ls -la public/vehicles public/city
