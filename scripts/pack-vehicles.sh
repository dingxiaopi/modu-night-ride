#!/bin/bash
# Builds the vehicle models in Blender (data/vehicles) and compresses them into what the game downloads (public/vehicles).
set -e
cd "$(dirname "$0")/.."
BLENDER=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}
mkdir -p data/vehicles public/vehicles
for n in ${@:-bus scooter bike}; do
  "$BLENDER" -b -P "scripts/vehicles/build-$n.py" -- "data/vehicles/$n.glb" 2>&1 | grep -E "triangles|Error|error|Traceback|line|bake" || true
  npx --yes @gltf-transform/cli@4.5.1 optimize "data/vehicles/$n.glb" "public/vehicles/$n.glb" --compress meshopt --flatten false --join false --instance false --palette false --simplify false --weld true --prune false >/dev/null
done
ls -la public/vehicles
