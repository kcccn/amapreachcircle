import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = path.join(ROOT, "web", "data");

test("cities.json, manifests, and driving field .bin packs are valid and consistent", () => {
  const citiesIndex = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "cities.json"), "utf8"));
  assert.ok(Array.isArray(citiesIndex.cities) && citiesIndex.cities.length > 0);
  const cityIds = new Set(citiesIndex.cities.map((c) => c.id));
  assert.ok(cityIds.has(citiesIndex.default_city), "default_city missing from cities list");

  for (const city of citiesIndex.cities) {
    const cityDir = path.join(DATA_DIR, city.folder);
    const manifest = JSON.parse(fs.readFileSync(path.join(cityDir, "manifest.json"), "utf8"));
    assert.equal(manifest.diurnal_delay.length, 24);
    assert.ok(Number.isInteger(manifest.grid_size) && manifest.grid_size > 0);
    assert.ok(Array.isArray(manifest.basemap_bbox) && manifest.basemap_bbox.length === 4, `${city.id}: missing basemap_bbox`);
    assert.ok(typeof manifest.validation_mape === "number", `${city.id}: missing validation_mape`);
    assert.ok(Array.isArray(manifest.origins) && manifest.origins.length > 0);

    const expectedBytes = 24 * manifest.grid_size * manifest.grid_size;
    for (const orig of manifest.origins) {
      assert.equal(orig.areas_24.length, 24, `${orig.id}: areas_24 length != 24`);
      const binPath = path.join(cityDir, "fields", `${orig.id}.bin`);
      assert.ok(fs.existsSync(binPath), `missing driving field binary: ${binPath}`);
      const raw = zlib.gunzipSync(fs.readFileSync(binPath));
      assert.equal(raw.byteLength, expectedBytes, `${orig.id}.bin decompressed size mismatch`);
    }

    if (manifest.road_graph) {
      const graphPath = path.join(cityDir, manifest.road_graph);
      assert.ok(fs.existsSync(graphPath), `${city.id}: missing road_graph ${manifest.road_graph}`);
      const gbuf = zlib.gunzipSync(fs.readFileSync(graphPath));
      assert.equal(gbuf.subarray(0, 4).toString("ascii"), "DRG1", `${city.id}: invalid DRG1 magic`);
      const n = gbuf.readUInt32LE(4);
      const m = gbuf.readUInt32LE(8);
      const expectedGraphBytes = 32 + n * 9 + m * 8;
      assert.equal(gbuf.byteLength, expectedGraphBytes, `${city.id}: DRG1 byte length mismatch`);
      assert.ok(Array.isArray(manifest.graph_bbox) && manifest.graph_bbox.length === 4, `${city.id}: missing graph_bbox`);
      assert.ok(
        manifest.select_bounds &&
          Array.isArray(manifest.select_bounds.center) &&
          manifest.select_bounds.center.length === 2 &&
          Number.isFinite(manifest.select_bounds.radius_km) &&
          manifest.select_bounds.radius_km > 0,
        `${city.id}: invalid or missing select_bounds`
      );
    }
  }
});

test("beijing_metro and shanghai_metro graphs and station_patches.bin.gz dimensions match", () => {
  for (const folder of ["beijing_metro", "shanghai_metro"]) {
    const metroDir = path.join(DATA_DIR, folder);
    const graph = JSON.parse(fs.readFileSync(path.join(metroDir, "metro_graph.json"), "utf8"));
    assert.ok(Array.isArray(graph.lines) && graph.lines.length >= 18, `${folder}: unexpected lines count`);
    assert.ok(Array.isArray(graph.stations) && graph.stations.length >= 350, `${folder}: unexpected stations count`);
    assert.ok(Array.isArray(graph.edges) && graph.edges.length > 0, `${folder}: missing edges`);
    assert.ok(graph.patch && Number.isInteger(graph.patch.size) && graph.patch.size > 0, `${folder}: invalid patch meta`);
    assert.ok(graph.patch.step_min > 0, `${folder}: invalid step_min`);

    const patchPath = path.join(metroDir, "station_patches.bin.gz");
    assert.ok(fs.existsSync(patchPath), `${folder}: missing station_patches.bin.gz`);
    const raw = zlib.gunzipSync(fs.readFileSync(patchPath));
    const expectedBytes = graph.stations.length * graph.patch.size * graph.patch.size;
    assert.equal(raw.byteLength, expectedBytes, `${folder}: station_patches.bin.gz decompressed size mismatch`);

    const roadsPath = path.join(metroDir, "walk_roads.bin.gz");
    assert.ok(fs.existsSync(roadsPath), `${folder}: missing walk_roads.bin.gz`);
    const wrd = zlib.gunzipSync(fs.readFileSync(roadsPath));
    assert.equal(wrd.subarray(0, 4).toString("ascii"), "WRD1", `${folder}: invalid WRD1 magic`);
    const rn = wrd.readUInt32LE(4);
    const re = wrd.readUInt32LE(8);
    assert.ok(rn > 50000 && re > 50000, `${folder}: unexpectedly small walk_roads graph`);
    assert.equal(wrd.byteLength, 32 + rn * 9 + re * 9, `${folder}: WRD1 byte length mismatch`);
  }
});
