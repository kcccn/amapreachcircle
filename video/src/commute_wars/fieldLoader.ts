import { staticFile } from "remotion";

export interface OriginMeta {
  id: string;
  name: string;
  group: string;
  wgs: [number, number];
  bbox_wgs: [number, number, number, number];
  areas_24: number[][];
  to_landmarks: Record<string, (number | null)[]>;
  area_0300_60m: number;
  area_1800_60m: number;
  shrink_pct_1800: number;
}

export interface BeijingManifest {
  city: string;
  city_name: string;
  grid_size: number;
  basemap_bbox: [number, number, number, number];
  origins: OriginMeta[];
}

export interface DecodedField {
  id: string;
  size: number;
  bbox: [number, number, number, number];
  /** 24 frames of 384x384 uint8; value 0..240 => *15s (0..60m), 255 => unreachable */
  hours: Uint8Array[];
}

let manifestPromise: Promise<BeijingManifest> | null = null;
const fieldCache = new Map<string, Promise<DecodedField>>();

export function loadManifest(): Promise<BeijingManifest> {
  if (!manifestPromise) {
    manifestPromise = fetch(staticFile("commute_wars/manifest.json")).then((r) => {
      if (!r.ok) throw new Error(`Failed to load manifest: ${r.status}`);
      return r.json();
    });
  }
  return manifestPromise;
}

async function gunzip(buf: ArrayBuffer): Promise<Uint8Array> {
  const ds = new DecompressionStream("gzip");
  const writer = ds.writable.getWriter();
  writer.write(new Uint8Array(buf));
  writer.close();
  const out = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(out);
}

export function loadField(originId: string): Promise<DecodedField> {
  const existing = fieldCache.get(originId);
  if (existing) return existing;

  const p = (async () => {
    const manifest = await loadManifest();
    const meta = manifest.origins.find((o) => o.id === originId);
    if (!meta) throw new Error(`Unknown originId: ${originId}`);
    const res = await fetch(staticFile(`commute_wars/fields/${originId}.bin`));
    if (!res.ok) throw new Error(`Failed to fetch field ${originId}: ${res.status}`);
    const raw = await gunzip(await res.arrayBuffer());
    const size = manifest.grid_size;
    const plane = size * size;
    const hours: Uint8Array[] = [];
    let prev = new Uint8Array(plane);
    for (let h = 0; h < 24; h++) {
      const slice = raw.subarray(h * plane, (h + 1) * plane);
      const cur = new Uint8Array(plane);
      if (h === 0) {
        cur.set(slice);
      } else {
        for (let i = 0; i < plane; i++) {
          cur[i] = (prev[i] + slice[i]) & 0xff;
        }
      }
      hours.push(cur);
      prev = cur;
    }
    return {
      id: originId,
      size,
      bbox: meta.bbox_wgs,
      hours,
    };
  })();

  fieldCache.set(originId, p);
  return p;
}

/**
 * Equirectangular local projection scaled by cos(39.9 deg) so Beijing aspect ratio
 * matches basemap.webp and real geography without distortion.
 */
const COS_LAT = Math.cos((39.9 * Math.PI) / 180);

export interface MapViewport {
  centerLon: number;
  centerLat: number;
  /** Degrees of longitude spanned across full canvas width */
  spanLon: number;
  width: number;
  height: number;
}

export function wgsToPx(
  lon: number,
  lat: number,
  vp: MapViewport
): [number, number] {
  const pxPerDegLon = vp.width / vp.spanLon;
  const pxPerDegLat = pxPerDegLon / COS_LAT;
  const x = vp.width * 0.5 + (lon - vp.centerLon) * pxPerDegLon;
  const y = vp.height * 0.5 - (lat - vp.centerLat) * pxPerDegLat;
  return [x, y];
}

export function pxToWgs(
  x: number,
  y: number,
  vp: MapViewport
): [number, number] {
  const pxPerDegLon = vp.width / vp.spanLon;
  const pxPerDegLat = pxPerDegLon / COS_LAT;
  const lon = vp.centerLon + (x - vp.width * 0.5) / pxPerDegLon;
  const lat = vp.centerLat - (y - vp.height * 0.5) / pxPerDegLat;
  return [lon, lat];
}

export function getBasemapRect(
  basemapBbox: [number, number, number, number],
  vp: MapViewport
): { left: number; top: number; width: number; height: number } {
  const [minLon, minLat, maxLon, maxLat] = basemapBbox;
  const [x0, y0] = wgsToPx(minLon, maxLat, vp);
  const [x1, y1] = wgsToPx(maxLon, minLat, vp);
  return { left: x0, top: y0, width: x1 - x0, height: y1 - y0 };
}
