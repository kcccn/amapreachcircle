import React, { useEffect, useRef } from "react";
import { Img, staticFile } from "remotion";
import {
  DecodedField,
  MapViewport,
  getBasemapRect,
  pxToWgs,
} from "./fieldLoader";

export type FrontlinePalette = "ice" | "crimson" | "cyberCyan" | "flameOrange";

export interface FrontlineLayerSpec {
  field: DecodedField;
  /** Continuous hour 0..23 (interpolates between floor and ceil hour) */
  hour: number;
  /** Cutoff travel time in minutes (0..60) */
  cutoffMin: number;
  palette: FrontlinePalette;
  /** Opacity multiplier 0..1 */
  opacity?: number;
  /** Show 03:00 60m ghost dashed outline */
  ghostOutline?: boolean;
  /** Extra red-alert pulse intensity on outer edge (0..1) */
  stalledPulse?: number;
}

interface Props {
  viewport: MapViewport;
  basemapBbox: [number, number, number, number];
  layers: FrontlineLayerSpec[];
  /** Enable golden intersection highlight between layers[0] and layers[1] */
  highlightIntersection?: boolean;
  /** Beat pulse 0..1 to pump frontline glow */
  beatPulse?: number;
  /** Optional dim overlay on basemap (0..1) */
  basemapOpacity?: number;
}

const PALETTES: Record<
  FrontlinePalette,
  {
    fill: [number, number, number];
    hatch: [number, number, number];
    edge: [number, number, number];
    core: [number, number, number];
  }
> = {
  ice: {
    fill: [22, 138, 210],
    hatch: [70, 200, 255],
    edge: [120, 235, 255],
    core: [235, 252, 255],
  },
  crimson: {
    fill: [212, 34, 62],
    hatch: [255, 92, 112],
    edge: [255, 76, 98],
    core: [255, 235, 238],
  },
  cyberCyan: {
    fill: [0, 178, 214],
    hatch: [56, 238, 255],
    edge: [110, 248, 255],
    core: [236, 255, 255],
  },
  flameOrange: {
    fill: [236, 102, 24],
    hatch: [255, 168, 72],
    edge: [255, 196, 86],
    core: [255, 247, 224],
  },
};

function sampleMinutes(field: DecodedField, hourFloat: number, lon: number, lat: number): number {
  const [minLon, minLat, maxLon, maxLat] = field.bbox;
  if (lon < minLon || lon > maxLon || lat < minLat || lat > maxLat) return 999;
  const s = field.size - 1;
  const fx = ((lon - minLon) / (maxLon - minLon)) * s;
  const fy = ((maxLat - lat) / (maxLat - minLat)) * s;
  const ix = Math.max(0, Math.min(s - 1, fx | 0));
  const iy = Math.max(0, Math.min(s - 1, fy | 0));
  const tx = fx - ix;
  const ty = fy - iy;

  const h0 = ((Math.floor(hourFloat) % 24) + 24) % 24;
  const h1 = (h0 + 1) % 24;
  const hf = hourFloat - Math.floor(hourFloat);

  const samplePlane = (plane: Uint8Array) => {
    const idx = iy * field.size + ix;
    const v00 = plane[idx];
    const v10 = plane[idx + 1];
    const v01 = plane[idx + field.size];
    const v11 = plane[idx + field.size + 1];
    if (v00 > 248 && v10 > 248 && v01 > 248 && v11 > 248) return 999;
    const d00 = v00 > 248 ? 64 : v00 * 0.25;
    const d10 = v10 > 248 ? 64 : v10 * 0.25;
    const d01 = v01 > 248 ? 64 : v01 * 0.25;
    const d11 = v11 > 248 ? 64 : v11 * 0.25;
    const top = d00 + (d10 - d00) * tx;
    const bot = d01 + (d11 - d01) * tx;
    return top + (bot - top) * ty;
  };

  const m0 = samplePlane(field.hours[h0]);
  if (hf < 0.001) return m0;
  const m1 = samplePlane(field.hours[h1]);
  if (m0 > 900 && m1 > 900) return 999;
  const c0 = m0 > 900 ? 64 : m0;
  const c1 = m1 > 900 ? 64 : m1;
  return c0 + (c1 - c0) * hf;
}

const CANVAS_W = 960;
const CANVAS_H = 540;

export const FrontlineCanvas: React.FC<Props> = ({
  viewport,
  basemapBbox,
  layers,
  highlightIntersection = false,
  beatPulse = 0,
  basemapOpacity = 0.92,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const cvs = canvasRef.current;
    if (!cvs) return;
    const ctx = cvs.getContext("2d");
    if (!ctx) return;

    const img = ctx.createImageData(CANVAS_W, CANVAS_H);
    const data = img.data;

    // Precompute lon/lat lookup tables for the 960x540 grid
    const scaleX = viewport.width / CANVAS_W;
    const scaleY = viewport.height / CANVAS_H;
    const lons = new Float32Array(CANVAS_W);
    const lats = new Float32Array(CANVAS_H);
    for (let x = 0; x < CANVAS_W; x++) {
      lons[x] = pxToWgs((x + 0.5) * scaleX, 0, viewport)[0];
    }
    for (let y = 0; y < CANVAS_H; y++) {
      lats[y] = pxToWgs(0, (y + 0.5) * scaleY, viewport)[1];
    }

    const edgeBand = 1.65 + beatPulse * 0.55;
    const coreBand = 0.65;

    // For intersection mode we track layer 0 & 1 reach
    const hasTwo = highlightIntersection && layers.length >= 2;
    const reach0 = hasTwo ? new Float32Array(CANVAS_W * CANVAS_H) : null;
    const reach1 = hasTwo ? new Float32Array(CANVAS_W * CANVAS_H) : null;

    // Optional ghost mask for any layer with ghostOutline
    for (let li = 0; li < layers.length; li++) {
      const layer = layers[li];
      const alphaMul = layer.opacity ?? 1;
      if (alphaMul <= 0.005) continue;
      const pal = PALETTES[layer.palette];
      const cut = layer.cutoffMin;
      const stall = layer.stalledPulse ?? 0;

      // 1. Ghost 03:00 60m dashed contour
      if (layer.ghostOutline) {
        const ghostMask = new Uint8Array(CANVAS_W * CANVAS_H);
        for (let y = 0; y < CANVAS_H; y++) {
          const lat = lats[y];
          const row = y * CANVAS_W;
          for (let x = 0; x < CANVAS_W; x++) {
            const t3 = sampleMinutes(layer.field, 3, lons[x], lat);
            if (t3 <= 60) ghostMask[row + x] = 1;
          }
        }
        for (let y = 1; y < CANVAS_H - 1; y++) {
          const row = y * CANVAS_W;
          for (let x = 1; x < CANVAS_W - 1; x++) {
            const idx = row + x;
            if (!ghostMask[idx]) continue;
            // Border pixel if any 4-neighbor is outside
            if (
              !ghostMask[idx - 1] ||
              !ghostMask[idx + 1] ||
              !ghostMask[idx - CANVAS_W] ||
              !ghostMask[idx + CANVAS_W]
            ) {
              // Dashed pattern along perimeter
              if (((x + y) & 15) < 9) {
                const p = idx * 4;
                data[p] = Math.min(255, data[p] + 100);
                data[p + 1] = Math.min(255, data[p + 1] + 210);
                data[p + 2] = Math.min(255, data[p + 2] + 255);
                data[p + 3] = Math.max(data[p + 3], Math.round(165 * alphaMul));
              }
            }
          }
        }
      }

      // 2. Active frontline fill + tactical hatching + glowing laser edge
      if (cut <= 0.1) continue;
      for (let y = 0; y < CANVAS_H; y++) {
        const lat = lats[y];
        const row = y * CANVAS_W;
        for (let x = 0; x < CANVAS_W; x++) {
          const tMin = sampleMinutes(layer.field, layer.hour, lons[x], lat);
          if (hasTwo && li === 0 && reach0) reach0[row + x] = tMin;
          if (hasTwo && li === 1 && reach1) reach1[row + x] = tMin;
          if (tMin > cut) continue;

          const distToEdge = cut - tMin;
          const p = (row + x) * 4;

          let r = pal.fill[0];
          let g = pal.fill[1];
          let b = pal.fill[2];
          let a = 0.24 + 0.18 * (1 - tMin / Math.max(15, cut));

          // Subtle 15-min iso contour rings inside conquered territory
          const mod15 = tMin % 15;
          if (tMin > 4 && (mod15 < 0.42 || mod15 > 14.58)) {
            r = pal.hatch[0];
            g = pal.hatch[1];
            b = pal.hatch[2];
            a = Math.max(a, 0.42);
          }

          // Diagonal 45-deg tactical hatch
          if (((x - y) & 7) === 0) {
            r = Math.round((r + pal.hatch[0]) * 0.5);
            g = Math.round((g + pal.hatch[1]) * 0.5);
            b = Math.round((b + pal.hatch[2]) * 0.5);
            a += 0.08;
          }

          // Laser frontline edge
          if (distToEdge < edgeBand) {
            const k = 1 - distToEdge / edgeBand;
            const boost = 0.65 + beatPulse * 0.35 + stall * 0.35;
            if (distToEdge < coreBand) {
              r = pal.core[0];
              g = pal.core[1];
              b = pal.core[2];
              a = Math.min(1, 0.92 * boost);
            } else {
              r = Math.round(pal.fill[0] + (pal.edge[0] - pal.fill[0]) * k);
              g = Math.round(pal.fill[1] + (pal.edge[1] - pal.fill[1]) * k);
              b = Math.round(pal.fill[2] + (pal.edge[2] - pal.fill[2]) * k);
              a = Math.min(0.95, (0.52 + 0.42 * k) * boost);
            }
          }

          const af = Math.min(1, a * alphaMul);
          // Screen-like additive blend so dual layers stay luminous
          data[p] = Math.min(255, Math.round(data[p] + r * af));
          data[p + 1] = Math.min(255, Math.round(data[p + 1] + g * af));
          data[p + 2] = Math.min(255, Math.round(data[p + 2] + b * af));
          data[p + 3] = Math.min(255, Math.max(data[p + 3], Math.round(af * 255)));
        }
      }
    }

    // 3. Golden Intersection Glow when both layers overlap
    if (hasTwo && reach0 && reach1) {
      const c0 = layers[0].cutoffMin;
      const c1 = layers[1].cutoffMin;
      const glow = 0.8 + beatPulse * 0.25;
      for (let i = 0; i < CANVAS_W * CANVAS_H; i++) {
        const t0 = reach0[i];
        const t1 = reach1[i];
        if (t0 <= c0 && t1 <= c1) {
          const p = i * 4;
          const margin = Math.min(c0 - t0, c1 - t1);
          const isRim = margin < 2.2;
          if (isRim) {
            data[p] = 255;
            data[p + 1] = 248;
            data[p + 2] = 200;
            data[p + 3] = 255;
          } else {
            data[p] = Math.min(255, Math.round(255 * glow));
            data[p + 1] = Math.min(255, Math.round(212 * glow));
            data[p + 2] = Math.min(255, Math.round(72 * glow));
            data[p + 3] = 228;
          }
        }
      }
    }

    ctx.putImageData(img, 0, 0);
  }, [viewport, layers, highlightIntersection, beatPulse]);

  const bmRect = getBasemapRect(basemapBbox, viewport);

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        overflow: "hidden",
        backgroundColor: "#060911",
      }}
    >
      {/* Crisp Dark OSM Vector Road Basemap */}
      <Img
        src={staticFile("commute_wars/basemap.webp")}
        style={{
          position: "absolute",
          left: bmRect.left,
          top: bmRect.top,
          width: bmRect.width,
          height: bmRect.height,
          opacity: basemapOpacity,
          filter: "contrast(1.18) brightness(1.08) saturate(1.05)",
          pointerEvents: "none",
        }}
      />

      {/* Subtle Tactical Radar Grid */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage:
            "linear-gradient(rgba(80,180,255,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(80,180,255,0.045) 1px, transparent 1px)",
          backgroundSize: "96px 96px",
          pointerEvents: "none",
        }}
      />

      {/* Real-time Frontline Field Canvas */}
      <canvas
        ref={canvasRef}
        width={CANVAS_W}
        height={CANVAS_H}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          imageRendering: "auto",
          filter: "drop-shadow(0 0 10px rgba(80, 220, 255, 0.18))",
        }}
      />

      {/* Cinematic Vignette */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(ellipse at 50% 50%, rgba(6,9,17,0) 52%, rgba(4,6,12,0.72) 100%)",
          pointerEvents: "none",
        }}
      />
    </div>
  );
};
