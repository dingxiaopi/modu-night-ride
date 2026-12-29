#!/bin/sh
# Compresses the avatars built by scripts/build-people.py (data/people) into what the game downloads (public/people).
set -e
cd "$(dirname "$0")/.."
mkdir -p public/people
for f in data/people/*.glb; do npx --yes @gltf-transform/cli@4.5.1 meshopt "$f" "public/people/$(basename "$f")" >/dev/null; done
# The two passers-by of the opening also come with small pictures (see FIRST in src/models.ts).
for n in m07 f02; do
  npx --yes @gltf-transform/cli@4.5.1 resize "data/people/$n.glb" "/tmp/$n-small.glb" --width 384 --height 384 >/dev/null
  npx --yes @gltf-transform/cli@4.5.1 meshopt "/tmp/$n-small.glb" "public/people/${n}_first.glb" >/dev/null
done
