#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p out/scenes
for id in S01-Hook S02-Caliber S03-Overview S04-BottomTen S05-Scroll S06-TopTen S07-ProvincialWar S08-Method; do
  echo "== render $id"
  npx remotion render src/index.ts "$id" "out/scenes/$id.mp4" --codec h264 --crf 18 --log error
done
echo "== done"
