import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DRIVE_APP_PATH = path.join(ROOT, "web", "js", "drive-app.js");

function loadDriveAppSandbox() {
  const makeStubEl = () => ({
    style: { setProperty() {}, removeProperty() {} },
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    setAttribute() {},
    getAttribute: () => null,
    appendChild() {},
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    textContent: "",
    innerHTML: "",
    clientWidth: 1280,
    clientHeight: 720,
    getContext: () => null,
  });

  const windowObj = {
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 1,
    addEventListener() {},
    matchMedia: () => ({ matches: false }),
    location: { search: "", pathname: "/", origin: "https://example.com" },
    history: { replaceState() {} },
  };
  windowObj.window = windowObj;

  const sandbox = {
    window: windowObj,
    self: windowObj,
    document: {
      body: makeStubEl(),
      getElementById: () => makeStubEl(),
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => makeStubEl(),
      createDocumentFragment: () => ({ appendChild() {} }),
      addEventListener() {},
    },
    navigator: { userAgent: "Mozilla/5.0", maxTouchPoints: 0, clipboard: null },
    location: windowObj.location,
    history: windowObj.history,
    localStorage: { getItem: () => null, setItem() {} },
    performance: { now: () => 0, getEntriesByType: () => [] },
    requestAnimationFrame: () => 0,
    cancelAnimationFrame() {},
    setTimeout,
    clearTimeout,
    URLSearchParams,
    console,
    Math,
    Map,
    Set,
    Float32Array,
    Uint8Array,
    Uint16Array,
  };

  const src = fs.readFileSync(DRIVE_APP_PATH, "utf8");
  vm.runInNewContext(src, sandbox, { filename: DRIVE_APP_PATH });
  return sandbox;
}

const sb = loadDriveAppSandbox();
const norm = (v) => JSON.parse(JSON.stringify(v));

test("wgsToGcj keeps out-of-China points unchanged and applies GCJ-02 shift in Beijing", () => {
  assert.deepEqual(norm(sb.wgsToGcj(0, 0)), [0, 0]);
  assert.deepEqual(norm(sb.wgsToGcj(-74.006, 40.7128)), [-74.006, 40.7128]);

  const [lon, lat] = sb.wgsToGcj(116.3109, 39.9838); // Zhongguancun
  assert.ok(lon > 116.312 && lon < 116.322, `unexpected GCJ lon ${lon}`);
  assert.ok(lat > 39.984 && lat < 39.992, `unexpected GCJ lat ${lat}`);
});

test("fmtTimeMin wraps midnight boundaries and formats HH:MM", () => {
  assert.equal(sb.fmtTimeMin(0), "00:00");
  assert.equal(sb.fmtTimeMin(1080), "18:00");
  assert.equal(sb.fmtTimeMin(1445), "00:05");
  assert.equal(sb.fmtTimeMin(-5), "23:55");
});

test("getAreaAtHour interpolates linearly across 10-minute rings", () => {
  const origin = {
    areas_24: Array.from({ length: 24 }, () => [10, 30, 60, 100, 150, 210]),
  };
  assert.equal(sb.getAreaAtHour(origin, 8, 0), 0);
  assert.equal(sb.getAreaAtHour(origin, 8, 10), 10);
  assert.equal(sb.getAreaAtHour(origin, 8, 15), 20);
  assert.equal(sb.getAreaAtHour(origin, 8, 60), 210);
});

test("createWebGLOverlay returns a safe no-op renderer when WebGL context is unavailable", () => {
  const fakeCanvas = { getContext: () => null, clientWidth: 800, clientHeight: 600 };
  const renderer = sb.createWebGLOverlay(fakeCanvas);
  assert.ok(renderer);
  for (const fn of ["setBbox", "uploadPair", "uploadRef", "uploadRawField", "setRawParams", "clear", "draw"]) {
    assert.equal(typeof renderer[fn], "function");
    assert.doesNotThrow(() => renderer[fn]());
  }
});

test("basemap diagnostic & fallback decisions handle PC WebGL, BiliApp raster, and failure modes", () => {
  const { decideBasemapInitial, decideBasemapDelayed } = sb.window.DriveBridge;

  // 1. Healthy PC / mobile browser WebGL
  assert.deepEqual(norm(decideBasemapInitial({ hasCanvas: true })), {
    enableFilter: false,
    addTileLayer: false,
    diagCode: null,
  });
  assert.deepEqual(
    norm(decideBasemapDelayed({ hasCanvas: true, hasTileImg: false, reqCount: 15, webglLost: false })),
    { enableFilter: false, addTileLayer: false, diagCode: null }
  );

  // 2. Healthy BiliApp raster mode (c=none, r=26): static filter ON, no duplicate TileLayer, NO E5 error
  assert.deepEqual(norm(decideBasemapInitial({ hasCanvas: false })), {
    enableFilter: true,
    addTileLayer: false,
    diagCode: null,
  });
  assert.deepEqual(
    norm(decideBasemapDelayed({ hasCanvas: false, hasTileImg: false, reqCount: 26, webglLost: false })),
    { enableFilter: true, addTileLayer: false, diagCode: null }
  );

  // 3. WebGL context lost
  assert.deepEqual(
    norm(decideBasemapDelayed({ hasCanvas: true, hasTileImg: false, reqCount: 10, webglLost: true })),
    { enableFilter: true, addTileLayer: true, diagCode: "E4:WEBGL_LOST" }
  );

  // 4. Completely blank basemap (no canvas, no tile img, 0 AMap requests)
  assert.deepEqual(
    norm(decideBasemapDelayed({ hasCanvas: false, hasTileImg: false, reqCount: 0, webglLost: false })),
    { enableFilter: true, addTileLayer: true, diagCode: "E5:NO_BASEMAP" }
  );

  // 5. WebGL canvas present but zero tile/style requests
  assert.deepEqual(
    norm(decideBasemapDelayed({ hasCanvas: true, hasTileImg: false, reqCount: 0, webglLost: false })),
    { enableFilter: false, addTileLayer: false, diagCode: "E7:NO_TILE_REQ" }
  );
});
