#!/bin/sh
# Compresses the avatars built by scripts/build-people.py (data/people) into what the game downloads (public/people).
set -e
cd "$(dirname "$0")/.."
mkdir -p public/people
for f in data/people/*.glb; do npx --yes @gltf-transform/cli@4.5.1 meshopt "$f" "public/people/$(basename "$f")" >/dev/null; done
