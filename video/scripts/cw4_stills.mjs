// 用法: node scripts/cw4_stills.mjs <outDir> <frame...>
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import path from "node:path";
import fs from "node:fs";
const [outDir, ...rest] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts") });
const composition = await selectComposition({ serveUrl, id: "CommuteWars-Beijing-v4" });
for (const f of rest.map(Number)) {
  await renderStill({ serveUrl, composition, frame: f, output: path.join(outDir, `f${String(f).padStart(4, "0")}.png`), timeoutInMilliseconds: 120000 });
  console.log("done", f);
}
