import type { Origin } from "./types";

export const STAGE_W = 1920;
export const STAGE_H = 1080;
export const MAP_ASPECT = STAGE_W / STAGE_H;

export const d2r = (d: number) => (d * Math.PI) / 180;
export const r2d = (r: number) => (r * 180) / Math.PI;

/** Web Mercator Y (radians). */
export const mercY = (lat: number) =>
  Math.log(Math.tan(Math.PI / 4 + d2r(lat) / 2));

export const invMercY = (y: number) => r2d(2 * Math.atan(Math.exp(y)) - Math.PI / 2);

export type View = {
  lon0: number; // degrees
  lon1: number;
  my0: number; // mercator radians (bottom)
  my1: number; // mercator radians (top)
  wm: number;
  hm: number;
  /** physical meters per screen pixel at the view center */
  mpp: number;
};

/**
 * 每个镜头的 16:9 视野：场 bbox 高度铺满屏幕高度，左右各露出约 420 px 底图。
 * 场 bbox 在 Web Mercator 里是正方形，因此永远居中。
 */
export function viewForOrigin(o: Origin): View {
  const [minLon, minLat, maxLon, maxLat] = o.bbox_wgs;
  const my0 = mercY(minLat);
  const my1 = mercY(maxLat);
  const cx = (d2r(minLon) + d2r(maxLon)) / 2;
  const cy = (my0 + my1) / 2;
  const hm = my1 - my0;
  const wm = hm * MAP_ASPECT;
  const midLat = invMercY(cy);
  return {
    lon0: r2d(cx - wm / 2),
    lon1: r2d(cx + wm / 2),
    my0: cy - hm / 2,
    my1: cy + hm / 2,
    wm,
    hm,
    mpp: ((wm * 6378137) / STAGE_W) * Math.cos(d2r(midLat)),
  };
}

export function projectX(v: View, lon: number) {
  return ((d2r(lon) - d2r(v.lon0)) / (d2r(v.lon1) - d2r(v.lon0))) * STAGE_W;
}

export function projectY(v: View, lat: number) {
  return ((v.my1 - mercY(lat)) / (v.my1 - v.my0)) * STAGE_H;
}

/** 场 bbox 在舞台上的像素矩形（恒为正方形，边长≈1080）。 */
export function fieldRect(v: View, o: Origin) {
  const [minLon, minLat, maxLon, maxLat] = o.bbox_wgs;
  const x = projectX(v, minLon);
  const y = projectY(v, maxLat);
  const w = projectX(v, maxLon) - x;
  const h = projectY(v, minLat) - y;
  return { x, y, w, h };
}

export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
export const easeInOutCubic = (t: number) => {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
