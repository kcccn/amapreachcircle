#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p out/scenes_v2
for id in V2-A-Hook V2-B-Caliber V2-C1-Plains V2-C2-Rivers V2-C3-Valleys V2-D-TopTen V2-E-Coda V2-F-Method; do
  echo "== render $id"
  npx remotion render src/index.ts "$id" "out/scenes_v2/$id.mp4" --codec h264 --crf 18 --concurrency 8 --log error
done
echo "== done"
