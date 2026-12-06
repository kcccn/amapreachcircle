import { copyFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..", "..");
const out = resolve(here, "..", "src", "data");
mkdirSync(out, { recursive: true });

const files = [
  [resolve(root, "data", "out", "ranking.json"), resolve(out, "ranking.json")],
  [resolve(root, "data", "raw", "china_land.geojson"), resolve(out, "china_land.json")],
  [resolve(root, "data", "out", "chengdu_rings.json"), resolve(out, "chengdu_rings.json")],
  [resolve(root, "data", "out", "shanghai_boundary.json"), resolve(out, "shanghai_boundary.json")],
  [resolve(root, "script", "timing_v2.json"), resolve(out, "timing_v2.json")],
];

for (const [src, dst] of files) {
  if (!existsSync(src)) {
    console.error("missing:", src);
    process.exit(1);
  }
  copyFileSync(src, dst);
  console.log("synced", dst);
}
