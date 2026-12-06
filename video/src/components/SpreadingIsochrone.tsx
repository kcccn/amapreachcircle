import React, { useEffect, useMemo, useRef, useState } from "react";
import { continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from "remotion";

export type FieldMeta = {
  adcode: string;
  name: string;
  center_wgs: [number, number];
  width: number;
  height: number;
  meters_per_pixel: number;
  origin_px: [number, number];
  minutes: number[];
  ring_area_km2: number[];
};

type Poly = { outer: [number, number][]; holes: [number, number][][] };
type Basemap = {
  adcode: string;
  width: number;
  height: number;
  land: Poly[];
  lakes: Poly[];
  rivers: [number, number][][];
  roads: {
    motorway: [number, number][][];
    trunk: [number, number][][];
    primary: [number, number][][];
    secondary?: [number, number][][];
  };
};

export type MapTheme = "dark" | "light";
export type MapPalette = "amber" | "cyan" | "crimson" | "gold" | "emerald";

type Props = {
  adcode: string;
  width?: number;
  height?: number;
  startFrame?: number;
  endFrame?: number;
  minutes?: number;
  ease?: number;
  theme?: MapTheme;
  palette?: MapPalette;
  displayMetersPerPixel?: number;
  dynamicZoom?: boolean;
  /** 底部极简时间轴 + 面积 + 比例尺 + 经纬度 */
  showHud?: boolean;
  /** 可选：章节标签，显示在右下角微信息区 */
  chapterLabel?: string;
};

const DARK_PALETTES: Record<MapPalette, [number, [number, number, number]][]> = {
  amber: [
    [0, [255, 250, 214]],
    [15, [255, 214, 102]],
    [30, [250, 166, 36]],
    [45, [232, 106, 28]],
    [60, [186, 48, 30]],
  ],
  cyan: [
    [0, [224, 253, 255]],
    [15, [118, 236, 245]],
    [30, [48, 192, 238]],
    [45, [28, 132, 216]],
    [60, [24, 76, 176]],
  ],
  crimson: [
    [0, [255, 236, 206]],
    [15, [255, 176, 114]],
    [30, [242, 112, 76]],
    [45, [206, 58, 72]],
    [60, [142, 32, 78]],
  ],
  gold: [
    [0, [255, 254, 232]],
    [15, [255, 230, 128]],
    [30, [255, 186, 48]],
    [45, [242, 134, 24]],
    [60, [204, 78, 20]],
  ],
  emerald: [
    [0, [224, 255, 236]],
    [15, [140, 240, 190]],
    [30, [48, 206, 150]],
    [45, [24, 150, 118]],
    [60, [14, 92, 78]],
  ],
};

const LIGHT_PALETTES: Record<MapPalette, [number, [number, number, number]][]> = {
  amber: [
    [0, [168, 56, 24]],
    [15, [206, 94, 34]],
    [30, [228, 138, 48]],
    [45, [240, 178, 88]],
    [60, [246, 210, 136]],
  ],
  cyan: [
    [0, [18, 74, 128]],
    [15, [28, 112, 168]],
    [30, [52, 152, 198]],
    [45, [96, 186, 216]],
    [60, [152, 212, 230]],
  ],
  crimson: [
    [0, [138, 28, 48]],
    [15, [184, 54, 62]],
    [30, [218, 96, 82]],
    [45, [236, 144, 118]],
    [60, [246, 190, 166]],
  ],
  gold: [
    [0, [154, 74, 16]],
    [15, [198, 114, 24]],
    [30, [228, 156, 42]],
    [45, [242, 192, 86]],
    [60, [248, 222, 146]],
  ],
  emerald: [
    [0, [12, 84, 66]],
    [15, [22, 122, 96]],
    [30, [42, 166, 128]],
    [45, [92, 202, 166]],
    [60, [150, 226, 196]],
  ],
};

function buildLut(stops: [number, [number, number, number]][]): Uint8Array {
  const a = new Uint8Array(601 * 3);
  for (let i = 0; i <= 600; i++) {
    const m = i / 10;
    let rgb = stops[stops.length - 1][1];
    for (let k = 1; k < stops.length; k++) {
      if (m <= stops[k][0]) {
        const [m0, c0] = stops[k - 1];
        const [m1, c1] = stops[k];
        const f = (m - m0) / (m1 - m0);
        rgb = [c0[0] + (c1[0] - c0[0]) * f, c0[1] + (c1[1] - c0[1]) * f, c0[2] + (c1[2] - c0[2]) * f];
        break;
      }
    }
    a[i * 3] = rgb[0];
    a[i * 3 + 1] = rgb[1];
    a[i * 3 + 2] = rgb[2];
  }
  return a;
}

const LUTS: Record<MapTheme, Record<MapPalette, Uint8Array>> = {
  dark: {
    amber: buildLut(DARK_PALETTES.amber),
    cyan: buildLut(DARK_PALETTES.cyan),
    crimson: buildLut(DARK_PALETTES.crimson),
    gold: buildLut(DARK_PALETTES.gold),
    emerald: buildLut(DARK_PALETTES.emerald),
  },
  light: {
    amber: buildLut(LIGHT_PALETTES.amber),
    cyan: buildLut(LIGHT_PALETTES.cyan),
    crimson: buildLut(LIGHT_PALETTES.crimson),
    gold: buildLut(LIGHT_PALETTES.gold),
    emerald: buildLut(LIGHT_PALETTES.emerald),
  },
};

const ACCENT_HEX: Record<MapTheme, Record<MapPalette, string>> = {
  dark: { amber: "#FFB52E", cyan: "#4DE2F7", crimson: "#FF785A", gold: "#FFD046", emerald: "#5BE3B0" },
  light: { amber: "#C24A1C", cyan: "#16629B", crimson: "#B02A3D", gold: "#B86614", emerald: "#1E8A6B" },
};

function drawPolys(ctx: CanvasRenderingContext2D, polys: Poly[]) {
  ctx.beginPath();
  for (const p of polys) {
    if (p.outer.length < 3) continue;
    ctx.moveTo(p.outer[0][0], p.outer[0][1]);
    for (let i = 1; i < p.outer.length; i++) ctx.lineTo(p.outer[i][0], p.outer[i][1]);
    ctx.closePath();
    for (const h of p.holes) {
      if (h.length < 3) continue;
      ctx.moveTo(h[0][0], h[0][1]);
      for (let i = 1; i < h.length; i++) ctx.lineTo(h[i][0], h[i][1]);
      ctx.closePath();
    }
  }
}

function drawLines(ctx: CanvasRenderingContext2D, lines: [number, number][][]) {
  ctx.beginPath();
  for (const ls of lines) {
    if (ls.length < 2) continue;
    ctx.moveTo(ls[0][0], ls[0][1]);
    for (let i = 1; i < ls.length; i++) ctx.lineTo(ls[i][0], ls[i][1]);
  }
  ctx.stroke();
}

const BASE_SS = 3; // 3 倍超采样绘制矢量底图，开头 2.5 倍特写主城区时路网依然锐利不糊

function renderBasemapLayers(
  bm: Basemap,
  theme: MapTheme
): {
  base: HTMLCanvasElement;
  litRoads: HTMLCanvasElement;
  flashRoads: HTMLCanvasElement;
  logicalW: number;
  logicalH: number;
} {
  // 锁定同比例尺的宽幅底图（>1900 px）用 2 倍超采样即可，避免画布过大爆内存
  const ss = bm.width > 1900 ? 2 : BASE_SS;
  const base = document.createElement("canvas");
  base.width = bm.width * ss;
  base.height = bm.height * ss;
  const ctx = base.getContext("2d")!;
  ctx.scale(ss, ss);

  const isDark = theme === "dark";

  // 海洋背景
  ctx.fillStyle = isDark ? "#060B16" : "#D4E3EE";
  ctx.fillRect(0, 0, bm.width, bm.height);

  // 陆地
  if (bm.land.length > 0) {
    drawPolys(ctx, bm.land);
    ctx.fillStyle = isDark ? "#0F1624" : "#F3F0E8";
    ctx.fill("evenodd");
    ctx.strokeStyle = isDark ? "#233552" : "#9FB8CA";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else {
    ctx.fillStyle = isDark ? "#0F1624" : "#F3F0E8";
    ctx.fillRect(0, 0, bm.width, bm.height);
  }

  // 细微测绘网格线（每 128 px 一条）
  ctx.strokeStyle = isDark ? "rgba(148, 178, 216, 0.045)" : "rgba(40, 56, 74, 0.055)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 128; x < bm.width; x += 128) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, bm.height);
  }
  for (let y = 128; y < bm.height; y += 128) {
    ctx.moveTo(0, y);
    ctx.lineTo(bm.width, y);
  }
  ctx.stroke();

  // 湖泊与大江大河二维水面（直接填成与海洋一致的 #060B16，不描边，彻底消除河口处与海岸线的重叠细线）
  if (bm.lakes.length > 0) {
    drawPolys(ctx, bm.lakes);
    ctx.fillStyle = isDark ? "#060B16" : "#D4E3EE";
    ctx.fill("evenodd");
  }

  // 河流（深水青蓝，线宽收精致，2.5x 特写和 1x 全景都协调不显粗）
  if (bm.rivers.length > 0) {
    ctx.strokeStyle = isDark ? "rgba(48, 152, 218, 0.44)" : "rgba(76, 144, 192, 0.65)";
    ctx.lineWidth = 1.25;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    drawLines(ctx, bm.rivers);
  }

  // 未被漫过时的底层路网（刻意压暗，让“被等时圈触达瞬间点亮”的反差拉满）
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (bm.roads.secondary && bm.roads.secondary.length > 0) {
    ctx.strokeStyle = isDark ? "rgba(148, 168, 196, 0.07)" : "rgba(71, 85, 105, 0.12)";
    ctx.lineWidth = 0.65;
    drawLines(ctx, bm.roads.secondary);
  }
  if (bm.roads.primary.length > 0) {
    ctx.strokeStyle = isDark ? "rgba(168, 188, 214, 0.11)" : "rgba(51, 65, 85, 0.18)";
    ctx.lineWidth = 0.9;
    drawLines(ctx, bm.roads.primary);
  }
  if (bm.roads.trunk.length > 0) {
    ctx.strokeStyle = isDark ? "rgba(188, 206, 228, 0.15)" : "rgba(38, 50, 68, 0.24)";
    ctx.lineWidth = 1.1;
    drawLines(ctx, bm.roads.trunk);
  }
  if (bm.roads.motorway.length > 0) {
    ctx.strokeStyle = isDark ? "rgba(210, 224, 242, 0.22)" : "rgba(24, 34, 48, 0.34)";
    ctx.lineWidth = 1.45;
    drawLines(ctx, bm.roads.motorway);
  }

  // 被等时圈漫过后永久“常亮”的圈内河流 + 4 级路网（3 倍超采样）
  const litRoads = document.createElement("canvas");
  litRoads.width = bm.width * ss;
  litRoads.height = bm.height * ss;
  const rctx = litRoads.getContext("2d")!;
  rctx.scale(ss, ss);
  rctx.lineCap = "round";
  rctx.lineJoin = "round";
  if (bm.rivers.length > 0) {
    rctx.strokeStyle = isDark ? "rgba(96, 216, 255, 0.58)" : "rgba(36, 118, 178, 0.72)";
    rctx.lineWidth = 1.45;
    drawLines(rctx, bm.rivers);
  }
  if (bm.roads.secondary && bm.roads.secondary.length > 0) {
    rctx.strokeStyle = isDark ? "rgba(255, 255, 255, 0.42)" : "rgba(20, 24, 34, 0.36)";
    rctx.lineWidth = 0.9;
    drawLines(rctx, bm.roads.secondary);
  }
  if (bm.roads.primary.length > 0) {
    rctx.strokeStyle = isDark ? "rgba(255, 255, 255, 0.58)" : "rgba(20, 24, 34, 0.48)";
    rctx.lineWidth = 1.15;
    drawLines(rctx, bm.roads.primary);
  }
  if (bm.roads.trunk.length > 0) {
    rctx.strokeStyle = isDark ? "rgba(255, 255, 255, 0.74)" : "rgba(20, 24, 34, 0.62)";
    rctx.lineWidth = 1.4;
    drawLines(rctx, bm.roads.trunk);
  }
  if (bm.roads.motorway.length > 0) {
    rctx.strokeStyle = isDark ? "rgba(255, 255, 255, 0.95)" : "rgba(20, 24, 34, 0.80)";
    rctx.lineWidth = 1.85;
    drawLines(rctx, bm.roads.motorway);
  }

  return { base, litRoads, flashRoads: litRoads, logicalW: bm.width, logicalH: bm.height };
}

export function estimateAreaAtMinute(meta: FieldMeta, t: number): number {
  const xs = [0, ...meta.minutes];
  const ys = [0, ...meta.ring_area_km2];
  for (let i = 1; i < xs.length; i++) {
    if (t <= xs[i]) return ys[i - 1] + ((ys[i] - ys[i - 1]) * (t - xs[i - 1])) / (xs[i] - xs[i - 1]);
  }
  return ys[ys.length - 1];
}

export const SpreadingIsochrone: React.FC<Props> = ({
  adcode,
  width = 1920,
  height = 1080,
  startFrame = 0,
  endFrame,
  minutes: minutesProp,
  ease = 0.25,
  theme = "dark",
  palette = "amber",
  displayMetersPerPixel,
  dynamicZoom = false,
  showHud = true,
  chapterLabel,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const spreadOffscreenRef = useRef<HTMLCanvasElement | null>(null);
  const pulseOffscreenRef = useRef<HTMLCanvasElement | null>(null);
  const [loaded, setLoaded] = useState<{
    v: Uint16Array;
    meta: FieldMeta;
    baseCanvas: HTMLCanvasElement | null;
    litRoads: HTMLCanvasElement | null;
    flashRoads: HTMLCanvasElement | null;
    bmLogicalW: number;
    bmLogicalH: number;
  } | null>(null);
  const [handle] = useState(() => delayRender(`field ${adcode} ${theme}`));

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const meta: FieldMeta = await (await fetch(staticFile(`fields/${adcode}.json`))).json();
      const img = new Image();
      img.src = staticFile(`fields/${adcode}.png`);
      await img.decode();
      const c = document.createElement("canvas");
      c.width = meta.width;
      c.height = meta.height;
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, meta.width, meta.height).data;
      const v = new Uint16Array(meta.width * meta.height);
      for (let i = 0; i < v.length; i++) v[i] = d[i * 4] * 256 + d[i * 4 + 1];

      let baseCanvas: HTMLCanvasElement | null = null;
      let litRoads: HTMLCanvasElement | null = null;
      let flashRoads: HTMLCanvasElement | null = null;
      let bmLogicalW = meta.width;
      let bmLogicalH = meta.height;
      try {
        const bmRes = await fetch(staticFile(`basemap/${adcode}.json`));
        if (bmRes.ok) {
          const bm: Basemap = await bmRes.json();
          const rendered = renderBasemapLayers(bm, theme);
          baseCanvas = rendered.base;
          litRoads = rendered.litRoads;
          flashRoads = rendered.flashRoads;
          bmLogicalW = rendered.logicalW;
          bmLogicalH = rendered.logicalH;
        }
      } catch {
        // 底图缺失时回退
      }

      if (!cancelled) {
        setLoaded({ v, meta, baseCanvas, litRoads, flashRoads, bmLogicalW, bmLogicalH });
        continueRender(handle);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [adcode, theme, handle]);

  const end = endFrame ?? durationInFrames - 1;
  const p = Math.min(1, Math.max(0, (frame - startFrame) / Math.max(1, end - startFrame)));
  const eased = p * (1 - ease) + (1 - Math.pow(1 - p, 1.8)) * ease;
  const t = minutesProp ?? eased * 60;

  const zoom = useMemo(() => {
    if (!loaded) return 1;
    const fitScale = Math.min(width, height) / loaded.meta.width;
    if (displayMetersPerPixel != null) {
      return loaded.meta.meters_per_pixel / displayMetersPerPixel;
    }
    if (dynamicZoom) {
      // 开头 2.55x 贴近主城区（能一眼认出熟悉的内环路与江河轮廓），随蔓延平滑拉远到 1.0x 全景
      const z = 1 + 1.55 * Math.pow(1 - p, 2.1);
      return fitScale * z;
    }
    return fitScale;
  }, [loaded, width, height, displayMetersPerPixel, dynamicZoom, p]);

  useEffect(() => {
    if (!loaded || !canvasRef.current) return;
    const { v, meta, baseCanvas, litRoads, flashRoads, bmLogicalW, bmLogicalH } = loaded;
    const { width: fw, height: fh } = meta;
    const isDark = theme === "dark";

    if (!spreadOffscreenRef.current) {
      spreadOffscreenRef.current = document.createElement("canvas");
    }
    const off = spreadOffscreenRef.current;
    if (off.width !== fw || off.height !== fh) {
      off.width = fw;
      off.height = fh;
    }
    const octx = off.getContext("2d")!;
    const imgData = octx.createImageData(fw, fh);
    const o = imgData.data;

    if (!pulseOffscreenRef.current) {
      pulseOffscreenRef.current = document.createElement("canvas");
    }
    const pulseOff = pulseOffscreenRef.current;
    if (pulseOff.width !== fw || pulseOff.height !== fh) {
      pulseOff.width = fw;
      pulseOff.height = fh;
    }
    const pctx = pulseOff.getContext("2d")!;
    const pulseData = pctx.createImageData(fw, fh);
    const pd = pulseData.data;

    const lut = LUTS[theme][palette];
    const tt = t * 1000;
    const FRONT = 1600;
    const ROAD_PULSE = 5500; // 道路被漫过后的 5.5 分钟内持续强光脉冲，再回落到柔和常亮
    const baseAlpha = isDark ? 148 : 138;

    for (let y = 0; y < fh; y++) {
      const row = y * fw;
      for (let x = 0; x < fw; x++) {
        const i = row + x;
        const val = v[i];
        if (val === 65535 || val > tt) continue;
        const age = tt - val;
        const li = Math.min(600, Math.round(val / 100)) * 3;
        let r = lut[li];
        let g = lut[li + 1];
        let b = lut[li + 2];
        let a = baseAlpha;

        // 前沿亮边 / 墨边（不画内部 10 分钟硬白线，避免与点亮的高速路网重叠打架）
        if (age < FRONT) {
          const k = 1 - age / FRONT;
          if (isDark) {
            r += (255 - r) * k * 0.92;
            g += (255 - g) * k * 0.92;
            b += (255 - b) * k * 0.92;
            a = baseAlpha + (255 - baseAlpha) * k;
          } else {
            r *= 1 - 0.35 * k;
            g *= 1 - 0.35 * k;
            b *= 1 - 0.35 * k;
            a = baseAlpha + 95 * k;
          }
        }

        const j = i * 4;
        o[j] = r;
        o[j + 1] = g;
        o[j + 2] = b;
        o[j + 3] = a;

        // 只要已被覆盖就保持常亮（不再衰减熄灭），前沿刚扫过时亮度再微增一档
        const pk = age < ROAD_PULSE ? 1.0 : 0.78;
        pd[j] = 255;
        pd[j + 1] = 255;
        pd[j + 2] = 255;
        pd[j + 3] = Math.round(255 * pk);
      }
    }
    octx.putImageData(imgData, 0, 0);

    // 动态点亮圈内常亮路网（2 倍/3 倍超采样底图按逻辑尺寸对齐！）
    if (litRoads) {
      octx.save();
      octx.globalCompositeOperation = "source-atop";
      const dx = meta.origin_px[0] - bmLogicalW / 2;
      const dy = meta.origin_px[1] - bmLogicalH / 2;
      octx.drawImage(litRoads, dx, dy, bmLogicalW, bmLogicalH);
      octx.restore();
    }

    // 在脉冲带内叠加强光路网（被覆盖那一刻小路瞬间亮起！）
    if (flashRoads) {
      pctx.putImageData(pulseData, 0, 0);
      pctx.save();
      pctx.globalCompositeOperation = "source-in";
      const dx = meta.origin_px[0] - bmLogicalW / 2;
      const dy = meta.origin_px[1] - bmLogicalH / 2;
      pctx.drawImage(flashRoads, dx, dy, bmLogicalW, bmLogicalH);
      pctx.restore();
    }

    const cv = canvasRef.current;
    if (cv.width !== width || cv.height !== height) {
      cv.width = width;
      cv.height = height;
    }
    const ctx = cv.getContext("2d")!;
    ctx.fillStyle = isDark ? "#060B16" : "#D4E3EE";
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(zoom, zoom);

    if (baseCanvas) {
      ctx.drawImage(baseCanvas, -bmLogicalW / 2, -bmLogicalH / 2, bmLogicalW, bmLogicalH);
    }
    ctx.translate(-meta.origin_px[0], -meta.origin_px[1]);
    ctx.drawImage(off, 0, 0);
    if (flashRoads) {
      ctx.save();
      ctx.globalCompositeOperation = isDark ? "lighter" : "source-over";
      ctx.drawImage(pulseOff, 0, 0);
      ctx.restore();
    }

    // 起点标记
    const [ox, oy] = meta.origin_px;
    const invZ = 1 / Math.max(0.4, zoom);
    ctx.beginPath();
    ctx.arc(ox, oy, 11 * invZ, 0, Math.PI * 2);
    ctx.fillStyle = isDark ? "rgba(255, 255, 255, 0.28)" : "rgba(22, 26, 34, 0.22)";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ox, oy, 5 * invZ, 0, Math.PI * 2);
    ctx.fillStyle = isDark ? "#FFFFFF" : "#161A22";
    ctx.fill();
    ctx.restore();
  }, [loaded, t, width, height, zoom, theme, palette]);

  const areaNow = useMemo(() => (loaded ? estimateAreaAtMinute(loaded.meta, t) : 0), [loaded, t]);
  const isDark = theme === "dark";
  const accent = ACCENT_HEX[theme][palette];
  const fg = isDark ? "#F8FAFC" : "#161A22";
  const fgMuted = isDark ? "rgba(248, 250, 252, 0.62)" : "rgba(22, 26, 34, 0.58)";
  const scaleKm = 20;
  const scalePx = loaded ? ((scaleKm * 1000) / loaded.meta.meters_per_pixel) * zoom : 0;
  const [lon, lat] = loaded?.meta.center_wgs ?? [0, 0];

  return (
    <div
      style={{
        position: "relative",
        width,
        height,
        overflow: "hidden",
        fontFamily: "'Noto Sans SC', Inter, sans-serif",
      }}
    >
      <canvas ref={canvasRef} style={{ width, height, display: "block" }} />

      {/* 柔和上下边缘压暗/淡白，保证排版可读性 */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 170,
          background: isDark
            ? "linear-gradient(180deg, rgba(6,11,22,0.82) 0%, rgba(6,11,22,0) 100%)"
            : "linear-gradient(180deg, rgba(243,240,232,0.88) 0%, rgba(243,240,232,0) 100%)",
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          height: 175,
          background: isDark
            ? "linear-gradient(0deg, rgba(6,11,22,0.88) 0%, rgba(6,11,22,0) 100%)"
            : "linear-gradient(0deg, rgba(243,240,232,0.92) 0%, rgba(243,240,232,0) 100%)",
          pointerEvents: "none",
        }}
      />

      {showHud && (
        <>
          {/* 右上：极简测绘微信息（章节 + 经纬度） */}
          <div
            style={{
              position: "absolute",
              top: 34,
              right: 48,
              textAlign: "right",
              color: fgMuted,
              fontFamily: "Inter, 'Noto Sans SC', sans-serif",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {chapterLabel && (
              <div style={{ fontSize: 18, fontWeight: 700, color: accent, letterSpacing: 2 }}>
                {chapterLabel}
              </div>
            )}
            {loaded && (
              <div style={{ fontSize: 16, marginTop: 6, letterSpacing: 0.8 }}>
                {lat.toFixed(2)}°N · {lon.toFixed(2)}°E
              </div>
            )}
          </div>

          {/* 左下：实时面积数字 */}
          <div
            style={{
              position: "absolute",
              left: 48,
              bottom: 34,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            <div style={{ fontSize: 16, color: fgMuted, letterSpacing: 1.5, marginBottom: 4 }}>
              1 小时驾车可达面积
            </div>
            <div style={{ fontSize: 58, fontWeight: 800, lineHeight: 1, color: accent }}>
              {Math.round(areaNow).toLocaleString("en-US")}
              <span style={{ fontSize: 22, marginLeft: 8, color: fg, opacity: 0.72 }}>km²</span>
            </div>
          </div>

          {/* 底部居中：极简 0→60 min 时间进度条 */}
          <div
            style={{
              position: "absolute",
              left: "50%",
              bottom: 38,
              transform: "translateX(-50%)",
              width: 560,
              fontFamily: "Inter, sans-serif",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "baseline",
                marginBottom: 10,
                color: fgMuted,
                fontSize: 15,
              }}
            >
              <span>驾车时长</span>
              <span style={{ color: fg, fontSize: 26, fontWeight: 800 }}>
                {Math.round(t)} <span style={{ fontSize: 15, fontWeight: 500, opacity: 0.7 }}>min</span>
              </span>
            </div>
            <div
              style={{
                position: "relative",
                height: 5,
                borderRadius: 999,
                background: isDark ? "rgba(255,255,255,0.16)" : "rgba(22,26,34,0.14)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${(t / 60) * 100}%`,
                  height: "100%",
                  background: accent,
                  borderRadius: 999,
                }}
              />
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                marginTop: 8,
                fontSize: 13,
                color: fgMuted,
              }}
            >
              {[0, 10, 20, 30, 40, 50, 60].map((m) => (
                <span
                  key={m}
                  style={{
                    color: t >= m - 0.5 ? fg : fgMuted,
                    fontWeight: t >= m - 0.5 ? 700 : 400,
                  }}
                >
                  {m}
                </span>
              ))}
            </div>
          </div>

          {/* 右下：比例尺 */}
          {loaded && scalePx > 12 && (
            <div
              style={{
                position: "absolute",
                right: 48,
                bottom: 42,
                color: fgMuted,
                fontSize: 16,
                fontFamily: "Inter, sans-serif",
              }}
            >
              <div
                style={{
                  width: scalePx,
                  height: 6,
                  borderLeft: `2px solid ${fg}`,
                  borderRight: `2px solid ${fg}`,
                  borderBottom: `2px solid ${fg}`,
                  opacity: 0.7,
                }}
              />
              <div style={{ textAlign: "center", marginTop: 5 }}>{scaleKm} km</div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
