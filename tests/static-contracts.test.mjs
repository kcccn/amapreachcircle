import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WEB = path.join(ROOT, "web");
const METRO_DIR = path.join(WEB, "js", "metro");

function listFiles(dir, ext) {
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(ext))
    .map((f) => path.join(dir, f));
}

test("JS syntax check: drive-app.js, drive-worker.js and all metro ES modules", () => {
  const driveApp = path.join(WEB, "js", "drive-app.js");
  execFileSync(process.execPath, ["--check", driveApp], { stdio: "pipe" });
  const driveWorker = path.join(WEB, "js", "drive-worker.js");
  execFileSync(process.execPath, ["--check", driveWorker], { stdio: "pipe" });

  const metroFiles = listFiles(METRO_DIR, ".js");
  assert.ok(metroFiles.length >= 6, "expected metro module files");
  for (const file of metroFiles) {
    const src = fs.readFileSync(file, "utf8");
    execFileSync(process.execPath, ["--input-type=module", "--check"], {
      input: src,
      stdio: "pipe",
    });
  }
});

test("ES module import/export integrity across web/js/metro/*.js", () => {
  const metroFiles = listFiles(METRO_DIR, ".js");
  const exportsByFile = new Map();

  for (const file of metroFiles) {
    const src = fs.readFileSync(file, "utf8");
    const ex = new Set();
    for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z_$][\w$]*)/g)) {
      ex.add(m[1]);
    }
    for (const m of src.matchAll(/export\s*\{([^}]+)\}/g)) {
      for (const part of m[1].split(",")) {
        const cleaned = part.trim();
        if (!cleaned) continue;
        const asMatch = cleaned.match(/^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/);
        ex.add(asMatch ? asMatch[2] : cleaned);
      }
    }
    exportsByFile.set(path.resolve(file), ex);
  }

  for (const file of metroFiles) {
    const src = fs.readFileSync(file, "utf8");
    for (const m of src.matchAll(/import\s*\{([^}]+)\}\s*from\s*["'](\.[^"']+)["']/g)) {
      const target = path.resolve(path.dirname(file), m[2]);
      assert.ok(fs.existsSync(target), `${path.basename(file)}: missing import target ${m[2]}`);
      const targetExports = exportsByFile.get(target);
      assert.ok(targetExports, `missing export table for ${m[2]}`);
      for (const rawName of m[1].split(",")) {
        const cleaned = rawName.trim();
        if (!cleaned) continue;
        const importedName = cleaned.split(/\s+as\s+/)[0].trim();
        assert.ok(
          targetExports.has(importedName),
          `${path.basename(file)}: "${importedName}" is not exported by ${m[2]}`
        );
      }
    }
  }
});

test("Toy packaging redlines on web/index.html and web/css/*.css", () => {
  const indexPath = path.join(WEB, "index.html");
  const stat = fs.statSync(indexPath);
  assert.ok(stat.size < 1024 * 1024, `index.html exceeds 1MB Toy limit: ${stat.size} bytes`);

  const html = fs.readFileSync(indexPath, "utf8");
  assert.match(html, /<meta\s+name=["']referrer["']\s+content=["']origin["']/i);

  for (const m of html.matchAll(/<(?:link|script)\b[^>]*?\b(?:href|src)=["']([^"']+)["']/gi)) {
    const url = m[1];
    if (/^https?:\/\//i.test(url)) continue;
    assert.ok(url.startsWith("./"), `local asset must use relative ./ path: ${url}`);
    const cleanUrl = url.slice(2).split("?")[0];
    const resolved = path.join(WEB, cleanUrl);
    assert.ok(fs.existsSync(resolved), `referenced local asset does not exist: ${url}`);
  }

  const filesToScan = [indexPath, ...listFiles(path.join(WEB, "css"), ".css")];
  for (const file of filesToScan) {
    const text = fs.readFileSync(file, "utf8");
    assert.doesNotMatch(
      text,
      /["'(]\/(?:css|js|data|assets)\//,
      `root-absolute asset path found in ${path.relative(ROOT, file)}`
    );
  }
});

test("DOM ID contract: static getElementById calls exist in web/index.html", () => {
  const html = fs.readFileSync(path.join(WEB, "index.html"), "utf8");
  const htmlIds = new Set(Array.from(html.matchAll(/\bid=["']([^"']+)["']/g), (m) => m[1]));
  const optionalLegacyIds = new Set(["originMeta"]);

  const jsFiles = [path.join(WEB, "js", "drive-app.js"), ...listFiles(METRO_DIR, ".js")];
  for (const file of jsFiles) {
    const src = fs.readFileSync(file, "utf8");
    for (const m of src.matchAll(/document\.getElementById\(\s*["']([^"']+)["']\s*\)/g)) {
      const id = m[1];
      if (optionalLegacyIds.has(id)) continue;
      assert.ok(
        htmlIds.has(id),
        `${path.relative(ROOT, file)} references missing DOM id="${id}"`
      );
    }
  }
});

test("CSS regression guard: no .amap-layer invert(), static #darkBasemapFilter below #glOverlay, #mapDiag present", () => {
  const css = fs.readFileSync(path.join(WEB, "css", "base.css"), "utf8");

  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1];
    const body = m[2];
    if (/\.amap-layers?\b/.test(selector)) {
      assert.doesNotMatch(
        body,
        /\binvert\(/i,
        `CSS rule "${selector.trim()}" must not apply invert() directly on .amap-layer/.amap-layers`
      );
    }
  }

  const glRule = css.match(/#glOverlay\s*\{([^}]*)\}/);
  assert.ok(glRule, "#glOverlay rule must exist");
  const glZ = Number(glRule[1].match(/z-index\s*:\s*(\d+)/)?.[1]);
  assert.ok(Number.isFinite(glZ), "#glOverlay must specify z-index");

  const filterRule = css.match(/#darkBasemapFilter\s*\{([^}]*)\}/);
  assert.ok(filterRule, "#darkBasemapFilter rule must exist");
  assert.match(filterRule[1], /backdrop-filter\s*:/i);
  const filterZ = Number(filterRule[1].match(/z-index\s*:\s*(\d+)/)?.[1]);
  assert.ok(Number.isFinite(filterZ), "#darkBasemapFilter must specify z-index");
  assert.ok(filterZ < glZ, `#darkBasemapFilter z-index (${filterZ}) must be strictly less than #glOverlay (${glZ})`);

  assert.match(css, /#mapDiag\s*\{/);
  assert.match(css, /#mapDiag\.show\s*\{/);
});

test("GLSL shaders in web/js/drive-app.js have no duplicate function definitions", () => {
  const js = fs.readFileSync(path.join(WEB, "js", "drive-app.js"), "utf8");
  for (const name of ["vsSource", "fsSource"]) {
    const m = js.match(new RegExp(`const\\s+${name}\\s*=\\s*\`([\\s\\S]*?)\`;`));
    assert.ok(m, `${name} GLSL template literal must exist`);
    const glsl = m[1].replace(/\/\/[^\n]*/g, "");
    const seen = new Set();
    const fnRe = /^\s*(?:void|float|int|bool|vec[234]|ivec[234]|mat[234])\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*\{/gm;
    for (const fm of glsl.matchAll(fnRe)) {
      const params = fm[2]
        .split(",")
        .map((p) => p.trim().split(/\s+/)[0] || "")
        .join(",");
      const sig = `${fm[1]}(${params})`;
      assert.ok(!seen.has(sig), `${name}: duplicate GLSL function definition "${sig}"`);
      seen.add(sig);
    }
    assert.ok(seen.has("main()"), `${name}: missing main()`);
  }
});

test("drive-worker init URL in web/js/drive-app.js resolves against location.href", () => {
  const js = fs.readFileSync(path.join(WEB, "js", "drive-app.js"), "utf8");
  const initFn = js.match(/function\s+ensureDriveWorker\s*\(\)\s*\{([\s\S]*?)^\}/m);
  assert.ok(initFn, "ensureDriveWorker() must exist");
  assert.match(
    initFn[1],
    /new\s+URL\(\s*`\.\/data\/\$\{folder\}\/\$\{manifest\.road_graph\}`\s*,\s*location\.href\s*\)\.href/,
    "driveWorker must receive an absolute URL resolved against location.href"
  );
  assert.doesNotMatch(
    initFn[1],
    /const\s+url\s*=\s*`\.\/data\//,
    "driveWorker must not be initialized with a raw relative ./data/ URL"
  );
});

test("WebGL uploadPair/uploadRef check buffer identity alongside cache key", () => {
  const js = fs.readFileSync(path.join(WEB, "js", "drive-app.js"), "utf8");
  assert.match(js, /if\s*\(\s*keyA\s*!==\s*uploadedKeyA\s*\|\|\s*imgA\s*!==\s*uploadedImgA\s*\)/);
  assert.match(js, /if\s*\(\s*keyB\s*!==\s*uploadedKeyB\s*\|\|\s*imgB\s*!==\s*uploadedImgB\s*\)/);
  assert.match(js, /if\s*\(\s*keyRef\s*!==\s*uploadedKeyRef\s*\|\|\s*img\s*!==\s*uploadedImgRef\s*\)/);
});

test("drive-worker produces distinct BPR-v5 isochrone fields for distinct Beijing points", async () => {
  const graphGz = path.join(WEB, "data", "beijing", "road_graph.bin.gz");
  const manifest = JSON.parse(fs.readFileSync(path.join(WEB, "data", "beijing", "manifest.json"), "utf8"));
  const raw = zlib.gunzipSync(fs.readFileSync(graphGz));
  const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);

  const phase1ByReq = new Map();
  let readyPromiseResolve;
  const readyPromise = new Promise((r) => { readyPromiseResolve = r; });
  const sandbox = {
    console, Math, Float32Array, Float64Array, Int32Array, Uint32Array, Uint16Array, Uint8Array, Int8Array,
    DataView, ArrayBuffer, Set, Map, Array, Object, Number, String, Error, JSON,
    setTimeout: () => {},
    Blob: class { constructor(a) { this.a = a; } stream() { return { pipeThrough: () => ab }; } },
    DecompressionStream: class {},
    Response: class { constructor(b) { this.b = b; } async arrayBuffer() { return this.b; } },
    fetch: async () => ({ ok: true, status: 200, arrayBuffer: async () => ab }),
    postMessage: (m) => {
      if (m.type === "ready") readyPromiseResolve(m);
      if (m.type === "phase1") phase1ByReq.set(m.reqId, m);
    },
  };
  sandbox.self = sandbox;
  vm.runInNewContext(fs.readFileSync(path.join(WEB, "js", "drive-worker.js"), "utf8"), sandbox);
  sandbox.onmessage({
    data: {
      type: "init",
      url: "https://example.com/road_graph.bin.gz",
      diurnalDelay: manifest.diurnal_delay,
      gridSize: manifest.grid_size || 384,
      landmarks: manifest.origins.map((o) => ({ id: o.id, wgs: o.wgs })),
    },
  });
  await readyPromise;

  sandbox.onmessage({ data: { type: "compute", reqId: 1, lon: 116.3105, lat: 39.9834, h0: 18, h1: 18 } });
  sandbox.onmessage({ data: { type: "compute", reqId: 2, lon: 116.4618, lat: 39.9087, h0: 18, h1: 18 } });

  const r1 = phase1ByReq.get(1);
  const r2 = phase1ByReq.get(2);
  assert.ok(r1 && r2, "both custom compute calls must emit phase1");
  let diffPixels = 0;
  for (let i = 0; i < r1.frames[18].length; i++) {
    if (r1.frames[18][i] !== r2.frames[18][i]) diffPixels++;
  }
  assert.ok(diffPixels > 1000, `expected >1000 differing pixels, got ${diffPixels}`);
});
