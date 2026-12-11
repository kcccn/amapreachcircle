import React, { useEffect, useMemo, useRef, useState } from "react";
import { continueRender, delayRender, staticFile, useCurrentFrame, useRemotionEnvironment } from "remotion";
import beijingRingsJson from "../data/beijing_rings.json";
import type { BeijingManifest, Origin } from "../ep01/types";
import {
  STAGE_H,
  STAGE_W,
  clamp,
  easeOutCubic,
  fieldRect,
  projectX,
  projectY,
  smoothstep,
  viewForOrigin,
} from "../ep01/geo";
import { Camera3D, cssTransformForCamera, projectStageToScreen } from "../ep01/geo3d";
import { areaAt, loadField, rushMixAt, sampleField, sampleSmoothHour, SENTINEL } from "../ep01/fields";

type XY = [number, number];
type RingsData = {
  ring2?: XY[][];
  ring3?: XY[][];
  ring4: XY[][];
  ring5: XY[][];
  ring6?: XY[][];
  litang_anli: XY[][];
  boundary?: XY[][];
};

const RINGS = beijingRingsJson as unknown as RingsData;
const BASE_SS = 3; // 3× 超采样底图 PNG（5760×3240），斜视推近依旧锐利

type MapSource = HTMLImageElement | HTMLCanvasElement;
type MapImages = { base: MapSource; lit: MapSource };
const mapImageCache = new Map<string, Promise<MapImages>>();

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`image load failed: ${src}`));
    img.src = src;
  });
}

function downscaleForPreview(img: HTMLImageElement, targetW = 960, targetH = 540): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = targetW;
  c.height = targetH;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "medium";
  ctx.drawImage(img, 0, 0, targetW, targetH);
  return c;
}

function loadMapImages(originId: string, preview = false) {
  const key = `${originId}_${preview ? "prev" : "full"}`;
  const hit = mapImageCache.get(key);
  if (hit) return hit;
  const p = Promise.all([
    loadImage(staticFile(`ep01/basemap/${originId}_base.png`)),
    loadImage(staticFile(`ep01/basemap/${originId}_lit.png`)),
  ]).then(([base, lit]) =>
    preview
      ? { base: downscaleForPreview(base), lit: downscaleForPreview(lit) }
      : { base, lit }
  );
  mapImageCache.set(key, p);
  return p;
}

/* ---------- 与 web 端一致的三段呼吸色板 ---------- */
type RGB = [number, number, number];
const FREE: [number, RGB][] = [
  [0, [254, 240, 138]],
  [0.35, [56, 189, 248]],
  [0.75, [37, 99, 235]],
  [1, [23, 54, 133]],
];
const MID: [number, RGB][] = [
  [0, [255, 246, 184]],
  [0.35, [251, 191, 36]],
  [0.75, [245, 158, 11]],
  [1, [146, 64, 14]],
];
const RUSH: [number, RGB][] = [
  [0, [254, 240, 138]],
  [0.35, [251, 146, 60]],
  [0.75, [244, 63, 94]],
  [1, [136, 19, 55]],
];

function ramp(t: number, stops: [number, RGB][]): RGB {
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0]) {
      const [t0, c0] = stops[i - 1];
      const [t1, c1] = stops[i];
      const f = (t - t0) / (t1 - t0 || 1);
      return [c0[0] + (c1[0] - c0[0]) * f, c0[1] + (c1[1] - c0[1]) * f, c0[2] + (c1[2] - c0[2]) * f];
    }
  }
  return stops[stops.length - 1][1];
}

function paletteColor(t: number, rushMix: number): RGB {
  if (rushMix <= 0.5) {
    const a = ramp(t, FREE);
    const b = ramp(t, MID);
    const f = rushMix * 2;
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  }
  const a = ramp(t, MID);
  const b = ramp(t, RUSH);
  const f = (rushMix - 0.5) * 2;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

export type Callout = {
  id: string;
  text: string;
  sub?: string;
  at: XY; // lon, lat
  dx: number;
  dy: number;
  appearAt: number; // 本幕局部秒
  hideAt?: number;
};

export type ExtraOriginLayer = {
  origin: Origin;
  hour: number;
  spreadMin: number;
  opacity?: number;
  label?: string;
  /** 可选色相区分（用于多起点同屏对比，避免撞色混为一团） */
  tintRgb?: RGB;
};

export type CustomMapPath = {
  id: string;
  coords: XY[];
  color: string;
  width?: number;
  opacity: number;
  /** 0..1 描绘进度（默认 1 全长） */
  progress?: number;
  /** 可选流动光点相位（0..1，沿线移动） */
  flowPhase?: number;
  /** 若设置（如 0.35），不画实线，而是画一条占全长该比例的渐隐长尾跑马灯扫过整条线路 */
  cometTailRatio?: number;
  /** 可选虚线样式 */
  dash?: number[];
  /** 可选站点圆点 */
  stations?: XY[];
};

export type CubicleGlow = {
  at: XY;
  opacity: number;
  timeSec: number;
};

export type PoeticArc = {
  id: string;
  from: XY;
  to: XY;
  progress: number; // 0..1 描绘进度
  opacity: number;
  archPx?: number; // 向上拱起像素高度
};

export type RingHighlights = {
  boundary?: number;
  ring2?: number;
  ring3?: number;
  ring4?: number;
  ring5?: number;
  ring6?: number;
  litangAnli?: number;
};

export type DistanceRings = {
  center: XY;
  radiiKm: number[];
  opacity: number;
};

export type CWStageProps = {
  manifest: BeijingManifest;
  origin: Origin;
  hour: number;
  spreadMin: number;
  /** 主等时圈不透明度（用于 03:00 -> 17:00 等平滑淡出交棒，避免硬跳） */
  mainOpacity?: number;
  /** 可选主等时圈色相覆盖（多起点同屏时区分色系） */
  mainTintRgb?: RGB;
  /** 开场路网流光动画强度（0..1，沿环路与干道流动） */
  roadFlowIntro?: number;
  /** 自定义地图矢量路径（地铁线路 / 距离对比箭头等） */
  customPaths?: CustomMapPath[];
  /** 深夜写字楼格子间暖光网格意象 */
  cubicleGlow?: CubicleGlow | null;
  /** 底部 24h 时间轴不透明度（用于柔和淡入淡出） */
  diurnalOpacity?: number;
  /** 幽灵参照：小时（默认 null 不画） */
  refHour?: number | null;
  refOpacity?: number;
  /** 可选第二条潮汐极限轮廓（如中关村 17:00 最小内边界），与 refHour 组成 24h 呼吸潮汐带 */
  innerTidalHour?: number | null;
  innerTidalOpacity?: number;
  ghostOrigins?: Origin[];
  /** 额外同时渲染的等时圈（如第 4 幕国贸/中关村/金融街三朵并开） */
  extraOrigins?: ExtraOriginLayer[];
  cameraScale?: number;
  cameraPan?: [number, number];
  /** 2.5D 沙盘斜视倾角（度），0 = 正俯视，34~36 = 纪录片低空斜视 */
  cameraPitch?: number;
  /** 2.5D 偏航旋转（度） */
  cameraYaw?: number;
  /** 地图整体饱和度与不透明度（04b 哲思段降饱和） */
  mapSaturate?: number;
  mapOpacity?: number;
  /** 本幕已过去秒数 */
  timeSec: number;
  /** 起点发射瞬间秒数（用于 Disney 预备微缩与脉冲涟漪） */
  launchAtSec?: number;
  callouts?: Callout[];
  /** 冲出北京市界外的等时圈高速触角高光提亮（0..1） */
  highlightOutsideBoundary?: number;
  /** 冲出指定物理半径圆外的等时圈触角高光（如天通苑 20min 突破 6km 圆直插小汤山） */
  highlightOutsideRadius?: { center: XY; radiusKm: number; opacity: number } | null;
  /** 仅点亮指定时间区间内的等时圈（如晚高峰 0-15min 温暖内核 或 45-60min 五环外沿） */
  highlightTimeBand?: { minSec: number; maxSec: number; opacity: number; rgb: RGB } | null;
  /** 五环内侧微弱警戒晕染（强化“连五环都摸不到”的空隙对比，0..1） */
  ring5TrapGlow?: number;
  ringHighlights?: RingHighlights;
  distanceRings?: DistanceRings | null;
  poeticArcs?: PoeticArc[];
  /** 可选直线对照（第 3 幕尾：天通苑到市中心直线之短） */
  straightCompare?: {
    from: XY;
    to: XY;
    progress: number;
    opacity: number;
    label?: string;
    commuterDotProgress?: number;
  } | null;
  hud?: "spread" | "diurnal" | "minimal" | "none";
  chapterLabel?: string;
  originLabel?: string;
  showOriginName?: boolean;
  showKpi?: boolean;
  kpiLabel?: string;
  kpiSub?: string;
  dimNote?: string;
  /** 是否在顶部叠加柔和地平线暗雾 */
  horizonHaze?: boolean;
  /** v4：等时圈锐利前沿强度（0..1），主圈与 extra 圈共用 */
  frontEdge?: number;
  /** v4：主圈 ∩ 第一个 extra 圈的交集熔金高亮 */
  overlapGlow?: { opacity: number; rgb: RGB } | null;
  /** v4：地图定位针（HTML 投影，带大字标签） */
  pins?: MapPin[];
  /** v4：隐藏默认的上下压暗渐变 */
  noVignette?: boolean;
};

export type MapPin = {
  id: string;
  at: XY;
  label?: string;
  color?: string;
  /** 0..1 出现进度（用于落针动画） */
  progress: number;
  labelSide?: "left" | "right" | "top" | "bottom";
};

function renderFieldOverlay(
  fields: Uint16Array[],
  hourFloat: number,
  threshold: number,
  rushMix: number,
  ow: number,
  oh: number,
  tintRgb?: RGB,
  edge = 0
): HTMLCanvasElement | null {
  if (threshold <= 1 || !fields.length) return null;
  const off = document.createElement("canvas");
  off.width = ow;
  off.height = oh;
  const octx = off.getContext("2d")!;
  const img = octx.createImageData(ow, oh);
  const data = img.data;
  // v4：锐利前沿。edge>0 时收窄羽化，并在外缘画一条近白高亮硬线
  const feather = edge > 0 ? 12 : 36;
  const edgeW = 34;
  const rimBand = tintRgb ? 110 : 120;
  for (let y = 0; y < oh; y++) {
    const vy = (y + 0.5) / oh;
    for (let x = 0; x < ow; x++) {
      const u = (x + 0.5) / ow;
      const sec = sampleSmoothHour(fields, hourFloat, u, vy);
      const j = (y * ow + x) * 4;
      if (sec >= SENTINEL || sec >= threshold + feather) continue;
      const inMask = 1 - smoothstep(threshold - feather, threshold + feather, sec);
      if (inMask <= 0.002) continue;
      const normT = clamp(sec / Math.max(300, threshold), 0, 1);
      let r: number;
      let g: number;
      let b: number;
      if (tintRgb) {
        const coreBoost = (1 - normT) * 0.42;
        const edgeDark = 1 - normT * 0.28;
        r = Math.min(255, tintRgb[0] * edgeDark + (255 - tintRgb[0]) * coreBoost);
        g = Math.min(255, tintRgb[1] * edgeDark + (255 - tintRgb[1]) * coreBoost);
        b = Math.min(255, tintRgb[2] * edgeDark + (255 - tintRgb[2]) * coreBoost);
      } else {
        [r, g, b] = paletteColor(normT, rushMix);
      }
      const rim = smoothstep(threshold - rimBand, threshold - feather * 0.2, sec) * inMask;
      const a = tintRgb
        ? inMask * (0.42 - 0.14 * normT) + rim * 0.48
        : inMask * (0.58 - 0.16 * normT) + rim * 0.18;
      let glow = rim * (tintRgb ? 0.52 : 0.22);
      let alpha = a;
      if (edge > 0) {
        const line =
          smoothstep(threshold - edgeW, threshold - edgeW * 0.35, sec) *
          (1 - smoothstep(threshold - 3, threshold + feather, sec));
        glow = Math.max(glow, line * 0.82 * edge);
        alpha = Math.max(alpha, line * 0.97 * edge);
      }
      data[j] = Math.min(255, r + (255 - r) * glow);
      data[j + 1] = Math.min(255, g + (255 - g) * glow);
      data[j + 2] = Math.min(255, b + (255 - b) * glow);
      data[j + 3] = Math.round(clamp(alpha, 0, 0.97) * 255);
    }
  }
  octx.putImageData(img, 0, 0);
  return off;
}

export const CWStage: React.FC<CWStageProps> = ({
  manifest,
  origin,
  hour,
  spreadMin,
  mainOpacity = 1,
  mainTintRgb,
  roadFlowIntro = 0,
  customPaths = [],
  cubicleGlow = null,
  diurnalOpacity = 1,
  refHour = null,
  refOpacity = 0.18,
  innerTidalHour = null,
  innerTidalOpacity = 0,
  ghostOrigins = [],
  extraOrigins = [],
  cameraScale = 1,
  cameraPan = [0, 0],
  cameraPitch = 0,
  cameraYaw = 0,
  mapSaturate = 1,
  mapOpacity = 1,
  timeSec,
  launchAtSec,
  callouts = [],
  highlightOutsideBoundary = 0,
  highlightOutsideRadius = null,
  highlightTimeBand = null,
  ring5TrapGlow = 0,
  ringHighlights,
  distanceRings = null,
  poeticArcs = [],
  straightCompare = null,
  hud = "spread",
  chapterLabel,
  originLabel,
  showOriginName = false,
  showKpi = true,
  kpiLabel = "1 小时驾车可达面积",
  kpiSub,
  dimNote,
  horizonHaze = true,
  frontEdge = 0,
  overlapGlow = null,
  pins = [],
  noVignette = false,
}) => {
  const frame = useCurrentFrame();
  const overlapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const { isRendering } = useRemotionEnvironment();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const maskedLitRef = useRef<HTMLCanvasElement | null>(null);
  const blueLitRef = useRef<{ src: MapSource; canvas: HTMLCanvasElement } | null>(null);
  const [mapImgs, setMapImgs] = useState<MapImages | null>(null);
  const [fieldsReady, setFieldsReady] = useState(false);
  const fieldsRef = useRef<{
    main: Uint16Array[];
    ghosts: Map<string, Uint16Array>;
    extras: Map<string, Uint16Array[]>;
  }>({
    main: [],
    ghosts: new Map(),
    extras: new Map(),
  });

  const view = useMemo(() => viewForOrigin(origin), [origin]);
  const rect = useMemo(() => fieldRect(view, origin), [view, origin]);
  const ghostKey = ghostOrigins.map((g) => g.id).join(",");
  const extraKey = extraOrigins.map((e) => e.origin.id).join(",");
  const extraOriginObjs = useMemo(() => extraOrigins.map((e) => e.origin), [extraKey]);

  // 载入底图 + 主地标 24h 场 + 幽灵场 + 额外叠加地标场
  useEffect(() => {
    let cancelled = false;
    setFieldsReady(false);
    const h = delayRender(`EP01 Beijing stage ${origin.id}`);
    (async () => {
      const mainPromises = Array.from({ length: 24 }, (_, hr) => loadField(origin.id, hr));
      const ghostPromises = refHour != null ? ghostOrigins.map((g) => loadField(g.id, refHour)) : [];
      const extraPromises = extraOriginObjs.map((eo) =>
        Promise.all(Array.from({ length: 24 }, (_, hr) => loadField(eo.id, hr)))
      );

      const [m, mainArr, ghostArr, extraArr] = await Promise.all([
        loadMapImages(origin.id, !isRendering),
        Promise.all(mainPromises),
        Promise.all(ghostPromises),
        Promise.all(extraPromises),
      ]);
      if (!cancelled) {
        const ghostMap = new Map<string, Uint16Array>();
        if (refHour != null) ghostOrigins.forEach((g, i) => ghostMap.set(g.id, ghostArr[i]));
        const extraMap = new Map<string, Uint16Array[]>();
        extraOriginObjs.forEach((eo, i) => extraMap.set(eo.id, extraArr[i]));
        fieldsRef.current = { main: mainArr, ghosts: ghostMap, extras: extraMap };
        setMapImgs(m);
        setFieldsReady(true);
      }
      continueRender(h);
    })();
    return () => {
      cancelled = true;
    };
  }, [origin.id, refHour, ghostKey, extraKey]);

  // 全局防露边安全锁：根据 cameraPan 自动补足最小缩放，彻底杜绝任何平移/斜视露边！
  const minSafeScale =
    1 + Math.abs(cameraPan[0]) / (STAGE_W * 0.48) + Math.abs(cameraPan[1]) / (STAGE_H * 0.48) + 0.04;
  const effectiveScale = Math.max(cameraScale, minSafeScale);

  const cam: Camera3D = {
    scale: effectiveScale,
    pan: cameraPan,
    pitch: cameraPitch,
    yaw: cameraYaw,
  };

  // 每帧绘制 4K Retina Canvas（3840×2160 物理像素，SVG 级刀锋锐度，大倾角特写零柔焦）
  useEffect(() => {
    if (!mapImgs || !fieldsReady || !canvasRef.current) return;
    const cv = canvasRef.current;
    // Studio 实时预览走极速代理模式（0.5× 540p 画布 + 0.25× 标量场采样，快 15 倍+），正式 render 自动恢复 2× 4K Retina 全画质
    const CANVAS_DPR = isRendering ? 2 : 0.5;
    const fieldScale = isRendering ? 1 : 0.25;
    const physW = Math.round(STAGE_W * CANVAS_DPR);
    const physH = Math.round(STAGE_H * CANVAS_DPR);
    if (cv.width !== physW || cv.height !== physH) {
      cv.width = physW;
      cv.height = physH;
    }
    const ctx = cv.getContext("2d")!;
    ctx.setTransform(CANVAS_DPR, 0, 0, CANVAS_DPR, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = isRendering ? "high" : "low";
    const { base, lit } = mapImgs;
    const { main, ghosts, extras } = fieldsRef.current;

    const h = ((hour % 24) + 24) % 24;
    const threshold = clamp(spreadMin, 0, 60) * 60;
    const rushMix = rushMixAt(manifest.diurnal_delay, h);

    const ow = Math.max(2, Math.round(rect.w * fieldScale));
    const oh = Math.max(2, Math.round(rect.h * fieldScale));
    const overlay = renderFieldOverlay(main, h, threshold, rushMix, ow, oh, mainTintRgb, frontEdge);

    // 幽灵场（03:00 参照）
    let ghostCanvas: HTMLCanvasElement | null = null;
    if (refHour != null && refOpacity > 0.005 && ghosts.size === 0) {
      const f = main[refHour];
      if (f) ghostCanvas = getGhost(`${origin.id}_${refHour}_${ow}`, f, ow, oh);
    }
    const ghostCanvases: { origin: Origin; rect: ReturnType<typeof fieldRect>; canvas: HTMLCanvasElement }[] = [];
    if (refHour != null && refOpacity > 0.005) {
      for (const g of ghostOrigins) {
        const f = ghosts.get(g.id);
        if (!f) continue;
        const gr = fieldRect(view, g);
        const gow = Math.max(2, Math.round(gr.w * fieldScale));
        const goh = Math.max(2, Math.round(gr.h * fieldScale));
        ghostCanvases.push({
          origin: g,
          rect: gr,
          canvas: getGhost(`${g.id}_${refHour}_${gow}`, f, gow, goh),
        });
      }
    }

    // 绘制舞台底色与 2D 镜头（使用防露边 effectiveScale）
    ctx.fillStyle = "#060B16";
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    ctx.save();
    ctx.translate(STAGE_W / 2 + cameraPan[0], STAGE_H / 2 + cameraPan[1]);
    ctx.scale(effectiveScale, effectiveScale);
    ctx.translate(-STAGE_W / 2, -STAGE_H / 2);

    ctx.drawImage(base, 0, 0, STAGE_W, STAGE_H);

    // 幽灵底影（清晰锐利的 03:00 发光外边界线 + 柔和青蓝底影）
    if (ghostCanvas) {
      ctx.save();
      ctx.globalAlpha = refOpacity;
      ctx.drawImage(ghostCanvas, rect.x, rect.y, rect.w, rect.h);
      ctx.restore();
    }
    // 可选最小潮汐内极限轮廓（如中关村 17:00 珊瑚红内极限线）
    if (innerTidalHour != null && innerTidalOpacity > 0.005) {
      const fIn = main[innerTidalHour];
      if (fIn) {
        const innerC = getGhost(`${origin.id}_inner_${innerTidalHour}_${ow}`, fIn, ow, oh, [248, 104, 116]);
        ctx.save();
        ctx.globalAlpha = innerTidalOpacity;
        ctx.drawImage(innerC, rect.x, rect.y, rect.w, rect.h);
        ctx.restore();
      }
    }
    for (const gc of ghostCanvases) {
      ctx.save();
      ctx.globalAlpha = refOpacity;
      ctx.drawImage(gc.canvas, gc.rect.x, gc.rect.y, gc.rect.w, gc.rect.h);
      ctx.restore();
    }

    // 主等时圈 + 4 级路网点亮（支持 mainOpacity 平滑淡出交棒）
    if (overlay && mainOpacity > 0.005) {
      ctx.save();
      ctx.globalAlpha = clamp(mainOpacity, 0, 1);
      ctx.drawImage(overlay, rect.x, rect.y, rect.w, rect.h);

      if (!maskedLitRef.current) maskedLitRef.current = document.createElement("canvas");
      const ml = maskedLitRef.current;
      const litScale = isRendering ? 2 : 0.5;
      const lw = Math.max(2, Math.round(rect.w * litScale));
      const lh = Math.max(2, Math.round(rect.h * litScale));
      if (ml.width !== lw || ml.height !== lh) {
        ml.width = lw;
        ml.height = lh;
      }
      const mctx = ml.getContext("2d")!;
      const litSSX = lit.width / STAGE_W;
      const litSSY = lit.height / STAGE_H;
      mctx.clearRect(0, 0, lw, lh);
      mctx.drawImage(lit, rect.x * litSSX, rect.y * litSSY, rect.w * litSSX, rect.h * litSSY, 0, 0, lw, lh);
      mctx.globalCompositeOperation = "destination-in";
      mctx.drawImage(overlay, 0, 0, lw, lh);
      mctx.globalCompositeOperation = "source-over";
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(ml, rect.x, rect.y, rect.w, rect.h);

      // 冲出北京市界外的青蓝高速触角高光提亮（真实市界反向蒙版，强化“越界而出”图形张力）
      if (highlightOutsideBoundary > 0.01 && RINGS.boundary && RINGS.boundary.length > 0) {
        ctx.save();
        ctx.beginPath();
        // 外框（逆时针/大矩形）+ 北京市界多边形 => evenodd 裁出“市界之外”区域
        ctx.rect(-STAGE_W, -STAGE_H, STAGE_W * 3, STAGE_H * 3);
        for (const ring of RINGS.boundary) {
          if (ring.length < 3) continue;
          ctx.moveTo(projectX(view, ring[0][0]), projectY(view, ring[0][1]));
          for (let i = 1; i < ring.length; i++) {
            ctx.lineTo(projectX(view, ring[i][0]), projectY(view, ring[i][1]));
          }
          ctx.closePath();
        }
        ctx.clip("evenodd");
        ctx.globalAlpha = clamp(highlightOutsideBoundary, 0, 1) * 0.92;
        ctx.globalCompositeOperation = "lighter";
        if (isRendering) {
          ctx.filter = "brightness(1.45) drop-shadow(0 0 8px rgba(125,211,252,0.95))";
        }
        ctx.drawImage(overlay, rect.x, rect.y, rect.w, rect.h);
        ctx.drawImage(ml, rect.x, rect.y, rect.w, rect.h);
        ctx.restore();
      }

      // 冲出指定物理半径圆外的等时圈触角高光（如天通苑 20min 突破 6km 圆冲向小汤山）
      if (highlightOutsideRadius && highlightOutsideRadius.opacity > 0.01) {
        const rx = projectX(view, highlightOutsideRadius.center[0]);
        const ry = projectY(view, highlightOutsideRadius.center[1]);
        const rPx = (highlightOutsideRadius.radiusKm * 1000) / view.mpp;
        ctx.save();
        ctx.beginPath();
        ctx.rect(-STAGE_W, -STAGE_H, STAGE_W * 3, STAGE_H * 3);
        ctx.arc(rx, ry, rPx, 0, Math.PI * 2, true);
        ctx.clip("evenodd");
        ctx.globalAlpha = clamp(highlightOutsideRadius.opacity, 0, 1) * 0.92;
        ctx.globalCompositeOperation = "lighter";
        if (isRendering) {
          ctx.filter = "brightness(1.55) drop-shadow(0 0 8px rgba(254,240,138,0.92))";
        }
        ctx.drawImage(overlay, rect.x, rect.y, rect.w, rect.h);
        ctx.drawImage(ml, rect.x, rect.y, rect.w, rect.h);
        ctx.restore();
      }

      // 指定时间带高光（如晚高峰 0-15min 温暖内核 或 45-60min 五环外沿）
      if (highlightTimeBand && highlightTimeBand.opacity > 0.01) {
        const bandCanvas = renderTimeBandOverlay(
          main,
          h,
          highlightTimeBand.minSec,
          highlightTimeBand.maxSec,
          highlightTimeBand.rgb,
          ow,
          oh
        );
        if (bandCanvas) {
          ctx.save();
          ctx.globalAlpha = clamp(highlightTimeBand.opacity, 0, 1);
          ctx.globalCompositeOperation = "lighter";
          ctx.drawImage(bandCanvas, rect.x, rect.y, rect.w, rect.h);
          ctx.restore();
        }
      }
      ctx.restore();
    }

    // 额外叠加起点（第 4 幕国贸/中关村/金融街三朵珊瑚红并开）
    let firstExtra: { canvas: HTMLCanvasElement; rect: ReturnType<typeof fieldRect> } | null = null;
    for (const eo of extraOrigins) {
      const eoFields = extras.get(eo.origin.id);
      if (!eoFields || eo.spreadMin <= 0.2 || (eo.opacity ?? 1) <= 0.01) continue;
      const eh = ((eo.hour % 24) + 24) % 24;
      const er = fieldRect(view, eo.origin);
      const eov = renderFieldOverlay(
        eoFields,
        eh,
        clamp(eo.spreadMin, 0, 60) * 60,
        rushMixAt(manifest.diurnal_delay, eh),
        Math.max(2, Math.round(er.w * fieldScale)),
        Math.max(2, Math.round(er.h * fieldScale)),
        eo.tintRgb,
        frontEdge
      );
      if (eov) {
        if (!firstExtra) firstExtra = { canvas: eov, rect: er };
        ctx.save();
        ctx.globalAlpha = eo.opacity ?? 0.85;
        ctx.globalCompositeOperation = "screen";
        ctx.drawImage(eov, er.x, er.y, er.w, er.h);
        // v4：extra 圈内同样点亮路网
        const lc = document.createElement("canvas");
        const ls = isRendering ? 2 : 0.5;
        lc.width = Math.max(2, Math.round(er.w * ls));
        lc.height = Math.max(2, Math.round(er.h * ls));
        const lctx = lc.getContext("2d")!;
        const sx = lit.width / STAGE_W;
        const sy = lit.height / STAGE_H;
        lctx.drawImage(lit, er.x * sx, er.y * sy, er.w * sx, er.h * sy, 0, 0, lc.width, lc.height);
        lctx.globalCompositeOperation = "destination-in";
        lctx.drawImage(eov, 0, 0, lc.width, lc.height);
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = (eo.opacity ?? 0.85) * 0.8;
        ctx.drawImage(lc, er.x, er.y, er.w, er.h);
        ctx.restore();
      }
    }

    // v4：主圈 ∩ 第一个 extra 圈 → 熔金交集
    if (overlapGlow && overlapGlow.opacity > 0.01 && overlay && firstExtra) {
      if (!overlapCanvasRef.current) overlapCanvasRef.current = document.createElement("canvas");
      const oc = overlapCanvasRef.current;
      const k = isRendering ? 1 : 0.5;
      oc.width = Math.round(STAGE_W * k);
      oc.height = Math.round(STAGE_H * k);
      const occ = oc.getContext("2d")!;
      occ.setTransform(k, 0, 0, k, 0, 0);
      occ.clearRect(0, 0, STAGE_W, STAGE_H);
      occ.drawImage(overlay, rect.x, rect.y, rect.w, rect.h);
      occ.globalCompositeOperation = "destination-in";
      occ.drawImage(firstExtra.canvas, firstExtra.rect.x, firstExtra.rect.y, firstExtra.rect.w, firstExtra.rect.h);
      occ.globalCompositeOperation = "source-in";
      occ.fillStyle = `rgb(${overlapGlow.rgb.join(",")})`;
      occ.fillRect(0, 0, STAGE_W, STAGE_H);
      occ.globalCompositeOperation = "source-over";
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = clamp(overlapGlow.opacity, 0, 1);
      if (isRendering) ctx.filter = "drop-shadow(0 0 6px rgba(255,214,102,0.9))";
      ctx.drawImage(oc, 0, 0, STAGE_W, STAGE_H);
      ctx.drawImage(oc, 0, 0, STAGE_W, STAGE_H);
      ctx.restore();
    }

    const inv = 1 / Math.max(0.55, effectiveScale);

    // 开场深夜路网蓝色呼吸光（将高精四级路网 lit 一次性染成清冷青蓝 #38bdf8，原生融合零折线）
    if (roadFlowIntro > 0.01) {
      if (!blueLitRef.current || blueLitRef.current.src !== lit) {
        const bc = document.createElement("canvas");
        bc.width = lit.width;
        bc.height = lit.height;
        const bctx = bc.getContext("2d")!;
        bctx.drawImage(lit, 0, 0);
        bctx.globalCompositeOperation = "source-in";
        bctx.fillStyle = "#FDE68A";
        bctx.fillRect(0, 0, bc.width, bc.height);
        bctx.globalCompositeOperation = "source-over";
        blueLitRef.current = { src: lit, canvas: bc };
      }
      const breath = 0.55 + 0.45 * Math.sin(timeSec * 1.05);
      const alphaMaster = clamp(roadFlowIntro, 0, 1) * breath;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = alphaMaster * 0.46;
      ctx.drawImage(blueLitRef.current.canvas, 0, 0, STAGE_W, STAGE_H);
      ctx.restore();
    }

    // 自定义矢量路径（中关村地铁 4/10 号线、天通苑南北距离对比矢量等）
    for (const cp of customPaths) {
      if (cp.opacity <= 0.01 || cp.coords.length < 2) continue;
      const pts = cp.coords.map((c) => [projectX(view, c[0]), projectY(view, c[1])] as XY);
      const prog = clamp(cp.progress ?? 1, 0, 1);
      if (prog <= 0.005) continue;

      // 计算累计长度表
      const cumLens: number[] = [0];
      for (let i = 1; i < pts.length; i++) {
        cumLens.push(cumLens[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      }
      const totalLen = cumLens[cumLens.length - 1];
      if (totalLen < 1) continue;

      const sampleAt = (d: number): XY => {
        if (d <= 0) return pts[0];
        if (d >= totalLen) return pts[pts.length - 1];
        let lo = 0;
        let hi = cumLens.length - 1;
        while (lo + 1 < hi) {
          const mid = (lo + hi) >> 1;
          if (cumLens[mid] <= d) lo = mid;
          else hi = mid;
        }
        const seg = cumLens[hi] - cumLens[lo] || 1;
        const f = (d - cumLens[lo]) / seg;
        return [pts[lo][0] + (pts[hi][0] - pts[lo][0]) * f, pts[lo][1] + (pts[hi][1] - pts[lo][1]) * f];
      };

      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      if (cp.cometTailRatio && cp.cometTailRatio > 0) {
        // 丝滑连续渐变光带模式：单条连续折线 + 线性透明渐变（彻底消除分段叠加造成的断断续续珠子感！）
        const headFrac = clamp(cp.flowPhase ?? prog, 0, 1 + cp.cometTailRatio);
        const tailLen = totalLen * cp.cometTailRatio;
        const headDist = headFrac * totalLen;
        const cStart = clamp(headDist - tailLen, 0, totalLen);
        const cEnd = clamp(headDist, 0, totalLen);

        if (cEnd - cStart > 0.5) {
          const pStart = sampleAt(cStart);
          const pEnd = sampleAt(cEnd);
          ctx.globalCompositeOperation = "lighter";

          // 构造完整连续折线（包含沿途所有真实拐点，零截断）
          ctx.beginPath();
          ctx.moveTo(pStart[0], pStart[1]);
          for (let i = 1; i < pts.length; i++) {
            if (cumLens[i] > cStart && cumLens[i] < cEnd) {
              ctx.lineTo(pts[i][0], pts[i][1]);
            }
          }
          ctx.lineTo(pEnd[0], pEnd[1]);

          // 用一条平滑线性渐变把整条光带从 0% 过渡到 92% 亮度
          const grad = ctx.createLinearGradient(pStart[0], pStart[1], pEnd[0], pEnd[1]);
          // 解析十六进制颜色为 RGB 以构造纯平滑 alpha 渐变
          const hex = cp.color.replace("#", "");
          const cr = parseInt(hex.slice(0, 2), 16) || 56;
          const cg = parseInt(hex.slice(2, 4), 16) || 189;
          const cb = parseInt(hex.slice(4, 6), 16) || 248;
          const baseA = clamp(cp.opacity, 0, 1);
          grad.addColorStop(0, `rgba(${cr},${cg},${cb},0)`);
          grad.addColorStop(0.45, `rgba(${cr},${cg},${cb},${(baseA * 0.28).toFixed(3)})`);
          grad.addColorStop(0.82, `rgba(${cr},${cg},${cb},${(baseA * 0.72).toFixed(3)})`);
          grad.addColorStop(1, `rgba(${cr},${cg},${cb},${(baseA * 0.96).toFixed(3)})`);

          // 外层柔光晕
          ctx.strokeStyle = grad;
          ctx.lineWidth = (cp.width ?? 2.8) * 1.9 * inv;
          ctx.globalAlpha = 0.35;
          ctx.stroke();

          // 内层丝滑亮芯
          ctx.lineWidth = (cp.width ?? 2.8) * 0.85 * inv;
          ctx.globalAlpha = 1.0;
          ctx.stroke();

          // 光带头部纤细亮核
          if (headDist >= 0 && headDist <= totalLen) {
            ctx.beginPath();
            ctx.arc(pEnd[0], pEnd[1], 3.2 * inv, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${cr},${cg},${cb},${(baseA * 0.42).toFixed(3)})`;
            ctx.fill();
            ctx.beginPath();
            ctx.arc(pEnd[0], pEnd[1], 1.5 * inv, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(255,255,255,${(baseA * 0.95).toFixed(3)})`;
            ctx.fill();
          }
        }
        ctx.restore();
        continue;
      }

      const targetLen = totalLen * prog;
      ctx.globalAlpha = clamp(cp.opacity, 0, 1);
      ctx.strokeStyle = cp.color;
      ctx.lineWidth = (cp.width ?? 3) * inv;
      if (cp.dash) ctx.setLineDash(cp.dash.map((d) => d * inv));
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) {
        if (cumLens[i] <= targetLen) {
          ctx.lineTo(pts[i][0], pts[i][1]);
        } else {
          const hp = sampleAt(targetLen);
          ctx.lineTo(hp[0], hp[1]);
          break;
        }
      }
      ctx.stroke();

      // 站点圆点
      if (cp.stations) {
        for (const st of cp.stations) {
          const sx = projectX(view, st[0]);
          const sy = projectY(view, st[1]);
          ctx.beginPath();
          ctx.arc(sx, sy, 4.2 * inv, 0, Math.PI * 2);
          ctx.fillStyle = "#060B16";
          ctx.fill();
          ctx.lineWidth = 2.0 * inv;
          ctx.strokeStyle = cp.color;
          ctx.stroke();
        }
      }

      // 沿线流动的发光列车/脉冲光点
      if (cp.flowPhase != null && totalLen > 1) {
        const dist = (((cp.flowPhase % 1) + 1) % 1) * targetLen;
        const dot = sampleAt(dist);
        ctx.beginPath();
        ctx.arc(dot[0], dot[1], 7.5 * inv, 0, Math.PI * 2);
        ctx.fillStyle = cp.color;
        ctx.globalAlpha = clamp(cp.opacity, 0, 1) * 0.38;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(dot[0], dot[1], 3.4 * inv, 0, Math.PI * 2);
        ctx.fillStyle = "#FFFFFF";
        ctx.globalAlpha = clamp(cp.opacity, 0, 1);
        ctx.fill();
      }
      ctx.restore();
    }

    // 深夜写字楼卫星夜景灯光（VIIRS 卫星光斑质感：柔暖径向城市光晕 + 细碎微光点群，零僵硬方块）
    if (cubicleGlow && cubicleGlow.opacity > 0.01) {
      const alpha = clamp(cubicleGlow.opacity, 0, 1);
      // 中关村及周边真实深夜亮灯办公聚集区（中关村广场/融科/海淀黄庄/五道口/知春路/苏州街/上地）
      const hubs: { wgs: XY; radiusPx: number; weight: number }[] = [
        { wgs: cubicleGlow.at, radiusPx: 54, weight: 1.0 },
        { wgs: [116.321, 39.985], radiusPx: 38, weight: 0.85 },
        { wgs: [116.317, 39.976], radiusPx: 40, weight: 0.82 },
        { wgs: [116.338, 39.993], radiusPx: 36, weight: 0.78 },
        { wgs: [116.340, 39.976], radiusPx: 34, weight: 0.72 },
        { wgs: [116.304, 39.975], radiusPx: 30, weight: 0.65 },
        { wgs: [116.311, 40.032], radiusPx: 42, weight: 0.76 },
      ];
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let hi = 0; hi < hubs.length; hi++) {
        const hub = hubs[hi];
        const hx = projectX(view, hub.wgs[0]);
        const hy = projectY(view, hub.wgs[1]);
        const r = hub.radiusPx * inv;
        const pulse = 0.86 + 0.14 * Math.sin(cubicleGlow.timeSec * 1.4 + hi * 1.1);
        const grad = ctx.createRadialGradient(hx, hy, 0, hx, hy, r);
        grad.addColorStop(0, `rgba(254, 249, 195, ${(0.22 * hub.weight * alpha * pulse).toFixed(3)})`);
        grad.addColorStop(0.32, `rgba(251, 191, 36, ${(0.11 * hub.weight * alpha * pulse).toFixed(3)})`);
        grad.addColorStop(0.68, `rgba(245, 158, 11, ${(0.035 * hub.weight * alpha * pulse).toFixed(3)})`);
        grad.addColorStop(1, "rgba(245, 158, 11, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(hx, hy, r, 0, Math.PI * 2);
        ctx.fill();

        // 细碎卫星微光点（极克制微弱亮度，模拟深夜高空遥感灯火）
        const dots = hi === 0 ? 14 : 7;
        for (let di = 0; di < dots; di++) {
          const s1 = Math.sin((hi + 1) * 127.1 + (di + 1) * 311.7) * 43758.5453;
          const s2 = Math.sin((hi + 1) * 269.5 + (di + 1) * 183.3) * 43758.5453;
          const u1 = s1 - Math.floor(s1);
          const u2 = s2 - Math.floor(s2);
          const angle = u1 * Math.PI * 2;
          const dist = Math.pow(u2, 0.72) * r * 0.78;
          const dx = hx + Math.cos(angle) * dist;
          const dy = hy + Math.sin(angle) * dist;
          const tw = 0.62 + 0.38 * Math.sin(cubicleGlow.timeSec * 2.1 + hi * 2.3 + di * 1.7);
          const dotR = (0.85 + (di % 3) * 0.45) * inv;
          ctx.beginPath();
          ctx.arc(dx, dy, dotR, 0, Math.PI * 2);
          ctx.fillStyle =
            di % 3 === 0
              ? `rgba(255, 255, 255, ${(0.45 * alpha * tw).toFixed(3)})`
              : `rgba(254, 240, 138, ${(0.36 * alpha * tw).toFixed(3)})`;
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 环路 / 市界 / 干道矢量微亮层（高对比冷暖反差 + 柔和外发光，确保一眼看清）
    if (ringHighlights) {
      const drawSegments = (
        segs: XY[][] | undefined,
        alpha: number | undefined,
        color: string,
        glowColor: string,
        width: number,
        dash: number[] = []
      ) => {
        if (!segs || !alpha || alpha <= 0.005) return;
        ctx.save();
        ctx.globalAlpha = clamp(alpha, 0, 1);
        ctx.strokeStyle = color;
        ctx.lineWidth = width * inv;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        if (isRendering) {
          ctx.shadowColor = glowColor;
          ctx.shadowBlur = 10 * inv;
        }
        ctx.setLineDash(dash.map((d) => d * inv));
        ctx.beginPath();
        for (const line of segs) {
          if (line.length < 2) continue;
          ctx.moveTo(projectX(view, line[0][0]), projectY(view, line[0][1]));
          for (let i = 1; i < line.length; i++) {
            ctx.lineTo(projectX(view, line[i][0]), projectY(view, line[i][1]));
          }
        }
        ctx.stroke();
        ctx.restore();
      };

      drawSegments(RINGS.boundary, ringHighlights.boundary, "#FEF08A", "rgba(254,240,138,0.88)", 3.0, [10, 6]);
      // 五环内侧微弱警戒晕染（用柔和宽描边强化红圈与五环间的空隙感）
      if (ring5TrapGlow > 0.01) {
        drawSegments(RINGS.ring5, ring5TrapGlow * 0.28, "#f86874", "rgba(248,104,116,0.55)", 14.0);
      }
      drawSegments(RINGS.ring6, ringHighlights.ring6, "#E2E8F0", "rgba(148,163,184,0.72)", 2.2);
      drawSegments(RINGS.ring5, ringHighlights.ring5, "#FFE4E6", "rgba(248,104,116,0.92)", 3.0);
      drawSegments(RINGS.ring4, ringHighlights.ring4, "#FDE68A", "rgba(251,191,36,0.82)", 2.6);
      drawSegments(RINGS.ring3, ringHighlights.ring3, "#FED7AA", "rgba(251,146,60,0.78)", 2.4);
      drawSegments(RINGS.ring2, ringHighlights.ring2, "#F8FAFC", "rgba(248,250,252,0.78)", 2.2);
      drawSegments(RINGS.litang_anli, ringHighlights.litangAnli, "#E0F2FE", "rgba(56,189,248,0.92)", 3.6);
    }

    // 物理等距参照圆（天通苑 6km / 11km）
    if (distanceRings && distanceRings.opacity > 0.01) {
      const cx = projectX(view, distanceRings.center[0]);
      const cy = projectY(view, distanceRings.center[1]);
      ctx.save();
      ctx.globalAlpha = distanceRings.opacity;
      ctx.strokeStyle = "rgba(226, 232, 240, 0.42)";
      ctx.lineWidth = 1.2 * inv;
      ctx.setLineDash([6 * inv, 6 * inv]);
      for (const km of distanceRings.radiiKm) {
        const rPx = (km * 1000) / view.mpp;
        ctx.beginPath();
        ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 直线对照（天通苑 -> 市中心，带缓慢挣扎的通勤光点与终点脉冲）
    if (straightCompare && straightCompare.opacity > 0.01 && straightCompare.progress > 0.01) {
      const x0 = projectX(view, straightCompare.from[0]);
      const y0 = projectY(view, straightCompare.from[1]);
      const x1 = projectX(view, straightCompare.to[0]);
      const y1 = projectY(view, straightCompare.to[1]);
      const p = clamp(straightCompare.progress, 0, 1);
      const ex = x0 + (x1 - x0) * p;
      const ey = y0 + (y1 - y0) * p;
      ctx.save();
      ctx.globalAlpha = straightCompare.opacity;
      ctx.strokeStyle = "rgba(248, 250, 252, 0.82)";
      ctx.lineWidth = 2.0 * inv;
      ctx.setLineDash([7 * inv, 6 * inv]);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.setLineDash([]);

      // 终点脉冲圈（市中心）
      if (p > 0.85) {
        const pulse = (Math.sin(timeSec * 3.5) + 1) * 0.5;
        ctx.beginPath();
        ctx.arc(x1, y1, (10 + pulse * 10) * inv, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(248, 104, 116, ${(0.75 * (1 - pulse * 0.5)).toFixed(2)})`;
        ctx.lineWidth = 1.8 * inv;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x1, y1, 4.5 * inv, 0, Math.PI * 2);
        ctx.fillStyle = "#f86874";
        ctx.fill();
      }

      // 缓慢爬行的早高峰通勤光点
      if (straightCompare.commuterDotProgress != null && straightCompare.commuterDotProgress > 0.01) {
        const cp = clamp(straightCompare.commuterDotProgress, 0, 1);
        const dx = x0 + (x1 - x0) * cp;
        const dy = y0 + (y1 - y0) * cp;
        ctx.beginPath();
        ctx.arc(dx, dy, 9 * inv, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(248, 104, 116, 0.35)";
        ctx.fill();
        ctx.beginPath();
        ctx.arc(dx, dy, 4 * inv, 0, Math.PI * 2);
        ctx.fillStyle = "#FEF08A";
        ctx.fill();
      }
      ctx.restore();
    }

    // 主起点锚点（带 Disney 6 帧预备微缩、发射脉冲涟漪与柔和透明度渐变）
    const drawPin = (wgs: XY, pulseElapsed?: number, pinAlpha = 1) => {
      if (pinAlpha <= 0.005) return;
      const ox = projectX(view, wgs[0]);
      const oy = projectY(view, wgs[1]);
      let pinScale = 1;
      ctx.save();
      ctx.globalAlpha = clamp(pinAlpha, 0, 1);
      if (pulseElapsed != null) {
        if (pulseElapsed >= -0.2 && pulseElapsed < 0) {
          // 发射前 6 帧预备微缩（Anticipation）
          const t = (pulseElapsed + 0.2) / 0.2;
          pinScale = 1 - 0.22 * Math.sin(t * Math.PI);
        } else if (pulseElapsed >= 0 && pulseElapsed < 1.1) {
          const t = easeOutCubic(pulseElapsed / 1.1);
          ctx.beginPath();
          ctx.arc(ox, oy, (10 + 36 * t) * inv, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(255,255,255,${(1 - t) * 0.65})`;
          ctx.lineWidth = 1.8 * inv;
          ctx.stroke();
          pinScale = 1 + 0.25 * (1 - t);
        }
      }
      ctx.beginPath();
      ctx.arc(ox, oy, 10 * inv * pinScale, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ox, oy, 4.4 * inv * pinScale, 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.restore();
    };

    const pulseElapsed = launchAtSec != null ? timeSec - launchAtSec : undefined;
    drawPin(origin.wgs, pulseElapsed, mainOpacity);
    for (const eo of extraOrigins) {
      drawPin(eo.origin.wgs, undefined, eo.opacity ?? 1);
    }

    ctx.restore();
  }, [
    mapImgs,
    fieldsReady,
    frame,
    hour,
    spreadMin,
    mainOpacity,
    mainTintRgb,
    roadFlowIntro,
    customPaths,
    cubicleGlow,
    refHour,
    refOpacity,
    innerTidalHour,
    innerTidalOpacity,
    ghostKey,
    extraKey,
    extraOrigins,
    effectiveScale,
    cameraPan,
    view,
    rect,
    origin,
    manifest.diurnal_delay,
    highlightOutsideBoundary,
    highlightOutsideRadius,
    highlightTimeBand,
    ring5TrapGlow,
    ringHighlights,
    distanceRings,
    straightCompare,
    timeSec,
    launchAtSec,
    frontEdge,
    overlapGlow,
  ]);

  const area = areaAt(origin, hour, spreadMin);
  const rushMix = rushMixAt(manifest.diurnal_delay, hour);
  const accent = rushMix > 0.66 ? "#f86874" : rushMix > 0.33 ? "#f59e0b" : "#38bdf8";

  const hh = Math.floor(((hour % 24) + 24) % 24);
  const mm = Math.floor((((hour % 1) + 1) % 1) * 60);
  const timeText = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;

  const scaleKm = 20;
  const scalePx = (scaleKm * 1000 * cameraScale) / view.mpp;
  const hazeStrength = horizonHaze ? clamp(cameraPitch / 36, 0, 1) : 0;

  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", background: "#060B16" }}>
      {/* 2.5D 透视地图容器 */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          transform: cssTransformForCamera(cam),
          transformOrigin: "50% 50%",
          opacity: mapOpacity,
          filter: mapSaturate !== 1 ? `saturate(${mapSaturate.toFixed(2)})` : undefined,
        }}
      >
        <canvas ref={canvasRef} style={{ width: STAGE_W, height: STAGE_H, display: "block" }} />
      </div>

      {/* 斜视地平线暗雾（Horizon Haze）：消除大倾角顶部远端切边，营造高空沙盘纵深 */}
      {hazeStrength > 0.02 && (
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: 260 + hazeStrength * 140,
            background: `linear-gradient(180deg, rgba(6,11,22,${(0.96 * hazeStrength + 0.12).toFixed(2)}) 0%, rgba(6,11,22,${(0.55 * hazeStrength).toFixed(2)}) 48%, rgba(6,11,22,0) 100%)`,
            pointerEvents: "none",
          }}
        />
      )}

      {!noVignette && (
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: 170,
            background: "linear-gradient(180deg, rgba(6,11,22,0.82) 0%, rgba(6,11,22,0) 100%)",
            pointerEvents: "none",
          }}
        />
      )}
      {!noVignette && (
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            height: hud === "diurnal" ? 290 : 230,
            background:
              "linear-gradient(0deg, rgba(6,11,22,0.92) 0%, rgba(6,11,22,0.56) 42%, rgba(6,11,22,0) 100%)",
            pointerEvents: "none",
          }}
        />
      )}

      {/* v4：直线对照标签（修复 v3 label 从不渲染） */}
      {straightCompare && straightCompare.label && straightCompare.progress > 0.6 && (() => {
        const [ax, ay] = projectStageToScreen(projectX(view, straightCompare.from[0]), projectY(view, straightCompare.from[1]), cam);
        const [bx, by] = projectStageToScreen(projectX(view, straightCompare.to[0]), projectY(view, straightCompare.to[1]), cam);
        const op = clamp((straightCompare.progress - 0.6) / 0.4, 0, 1) * straightCompare.opacity;
        return (
          <div
            style={{
              position: "absolute",
              left: (ax + bx) / 2 + 26,
              top: (ay + by) / 2 - 30,
              opacity: op,
              transform: `scale(${0.85 + 0.15 * op})`,
              transformOrigin: "0% 50%",
              padding: "8px 18px",
              borderRadius: 8,
              background: "rgba(8,13,26,0.88)",
              border: "2px solid rgba(248,104,116,0.9)",
              color: "#FFE4E6",
              fontFamily: "Barlow, Inter, 'Noto Sans SC', sans-serif",
              fontSize: 40,
              fontWeight: 800,
              whiteSpace: "nowrap",
              fontVariantNumeric: "tabular-nums",
              boxShadow: "0 0 28px rgba(248,104,116,0.45)",
            }}
          >
            {straightCompare.label}
          </div>
        );
      })()}

      {/* v4：定位针 */}
      {pins.map((p) => {
        if (p.progress <= 0.001) return null;
        const [px, py] = projectStageToScreen(projectX(view, p.at[0]), projectY(view, p.at[1]), cam);
        const pr = clamp(p.progress, 0, 1);
        const drop = (1 - easeOutCubic(pr)) * -60;
        const col = p.color ?? "#F8FAFC";
        const side = p.labelSide ?? "right";
        const labelPos: React.CSSProperties =
          side === "right"
            ? { left: 30, top: -26 }
            : side === "left"
              ? { right: 30, top: -26 }
              : side === "top"
                ? { left: "50%", bottom: 34, transform: "translateX(-50%)" }
                : { left: "50%", top: 30, transform: "translateX(-50%)" };
        return (
          <div key={p.id} style={{ position: "absolute", left: px, top: py, opacity: Math.min(1, pr * 3) }}>
            <div
              style={{
                position: "absolute",
                left: -40,
                top: -40,
                width: 80,
                height: 80,
                borderRadius: 40,
                border: `3px solid ${col}`,
                opacity: pr < 1 ? 1 - pr : 0,
                transform: `scale(${0.3 + pr * 1.2})`,
              }}
            />
            <div
              style={{
                position: "absolute",
                left: -12,
                top: -12 + drop,
                width: 24,
                height: 24,
                borderRadius: 12,
                background: col,
                boxShadow: `0 0 0 6px ${col}44, 0 0 30px ${col}`,
              }}
            />
            {p.label && (
              <div
                style={{
                  position: "absolute",
                  ...labelPos,
                  whiteSpace: "nowrap",
                  fontFamily: "'Noto Sans SC', sans-serif",
                  fontSize: 40,
                  fontWeight: 900,
                  color: "#FFFFFF",
                  textShadow: `0 0 18px ${col}, 0 4px 18px rgba(0,0,0,0.9)`,
                  opacity: clamp(pr * 2 - 1, 0, 1),
                }}
              >
                {p.label}
              </div>
            )}
          </div>
        );
      })}

      {/* 诗意微光拱形弧线（04b 哲思段，从斜视地面精确 3D 投影并向上轻拱） */}
      {poeticArcs.length > 0 && (
        <svg style={{ position: "absolute", inset: 0, width: STAGE_W, height: STAGE_H, pointerEvents: "none" }}>
          <defs>
            <filter id="arcGlow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="3.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          {poeticArcs.map((arc) => {
            if (arc.opacity <= 0.01 || arc.progress <= 0.01) return null;
            const [x0, y0] = projectStageToScreen(projectX(view, arc.from[0]), projectY(view, arc.from[1]), cam);
            const [x1, y1] = projectStageToScreen(projectX(view, arc.to[0]), projectY(view, arc.to[1]), cam);
            const mx = (x0 + x1) / 2;
            const my = (y0 + y1) / 2 - (arc.archPx ?? 78);
            const p = clamp(arc.progress, 0, 1);
            // 用 24 段折线精确截取二次贝塞尔 0..p
            const pts: string[] = [];
            const steps = 28;
            for (let i = 0; i <= steps; i++) {
              const t = (i / steps) * p;
              const invT = 1 - t;
              const bx = invT * invT * x0 + 2 * invT * t * mx + t * t * x1;
              const by = invT * invT * y0 + 2 * invT * t * my + t * t * y1;
              pts.push(`${bx.toFixed(1)},${by.toFixed(1)}`);
            }
            const headT = p;
            const invH = 1 - headT;
            const hx = invH * invH * x0 + 2 * invH * headT * mx + headT * headT * x1;
            const hy = invH * invH * y0 + 2 * invH * headT * my + headT * headT * y1;
            return (
              <g key={arc.id} opacity={arc.opacity} filter="url(#arcGlow)">
                <polyline
                  points={pts.join(" ")}
                  fill="none"
                  stroke="rgba(186, 230, 253, 0.78)"
                  strokeWidth={1.8}
                  strokeDasharray="6 6"
                  strokeLinecap="round"
                />
                <circle cx={x0} cy={y0} r={3.5} fill="#E0F2FE" />
                <circle cx={hx} cy={hy} r={4.2} fill="#FFFFFF" />
              </g>
            );
          })}
        </svg>
      )}

      {/* 引线批注（2 阶段 Disney 延迟跟进：折线先抽出，延迟 4 帧毛玻璃标签落位；精确 3D 投影锚点） */}
      {callouts.map((c) => {
        const dt = timeSec - c.appearAt;
        if (dt <= 0) return null;
        const hideAlpha = c.hideAt != null ? clamp((c.hideAt - timeSec) / 0.35, 0, 1) : 1;
        if (hideAlpha <= 0.01) return null;

        const lineP = easeOutCubic(clamp(dt / 0.32, 0, 1));
        const labelP = easeOutCubic(clamp((dt - 0.13) / 0.36, 0, 1)); // 延迟 ~4 帧跟进

        const [sx, sy] = projectStageToScreen(projectX(view, c.at[0]), projectY(view, c.at[1]), cam);
        const lx = sx + c.dx;
        const ly = sy + c.dy;
        const midX = sx + c.dx * 0.42;

        // 沿 2 段折线插值绘制进度
        const p1x = sx + (midX - sx) * clamp(lineP * 2, 0, 1);
        const p1y = sy + (ly - sy) * clamp(lineP * 2, 0, 1);
        const p2x = midX + (lx - midX) * clamp(lineP * 2 - 1, 0, 1);
        const p2y = ly;
        const pts = lineP <= 0.5 ? `${sx},${sy} ${p1x},${p1y}` : `${sx},${sy} ${midX},${ly} ${p2x},${p2y}`;

        return (
          <React.Fragment key={c.id}>
            <svg style={{ position: "absolute", inset: 0, width: STAGE_W, height: STAGE_H, pointerEvents: "none" }}>
              <polyline
                points={pts}
                fill="none"
                stroke={`rgba(248,250,252,${0.62 * hideAlpha})`}
                strokeWidth={1.3}
              />
              <circle cx={sx} cy={sy} r={3.4} fill={`rgba(248,250,252,${0.95 * hideAlpha * lineP})`} />
              <circle
                cx={sx}
                cy={sy}
                r={7}
                fill="none"
                stroke={`rgba(248,250,252,${0.32 * hideAlpha * lineP})`}
                strokeWidth={1}
              />
            </svg>
            <div
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                transform: `translate3d(${(c.dx >= 0 ? lx + 10 : lx - 10).toFixed(2)}px, ${(ly - 28 + (1 - labelP) * 10).toFixed(2)}px, 0) ${c.dx >= 0 ? "" : "translateX(-100%)"}`,
                willChange: "transform",
                opacity: labelP * hideAlpha,
                padding: "8px 18px",
                borderRadius: 6,
                background: "rgba(8,13,26,0.90)",
                border: "1.5px solid rgba(248,250,252,0.4)",
                color: "#FFFFFF",
                fontFamily: "'Noto Sans SC', sans-serif",
                fontSize: 32,
                fontWeight: 800,
                letterSpacing: 1.2,
                whiteSpace: "nowrap",
              }}
            >
              <span>{c.text}</span>
              {c.sub && (
                <span
                  style={{
                    marginLeft: 14,
                    fontFamily: "Barlow, Inter, 'Noto Sans SC', sans-serif",
                    fontVariantNumeric: "tabular-nums",
                    fontSize: 30,
                    fontWeight: 800,
                    color: "#FCD34D",
                  }}
                >
                  {c.sub}
                </span>
              )}
            </div>
          </React.Fragment>
        );
      })}

      {/* 左上与右上旧 HUD 仅在 spread/minimal 模式下显示；diurnal 与 none 模式保持零角落干扰 */}
      {hud !== "none" && hud !== "diurnal" && (
        <div
          style={{
            position: "absolute",
            top: 40,
            left: 52,
            display: "flex",
            alignItems: "center",
            gap: 14,
            fontFamily: "Inter, 'Noto Sans SC', sans-serif",
            fontVariantNumeric: "tabular-nums",
            pointerEvents: "none",
          }}
        >
          <div style={{ width: 3, height: 34, borderRadius: 2, background: accent }} />
          <div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 12 }}>
              <span style={{ fontSize: 28, fontWeight: 800, color: "#F8FAFC", letterSpacing: 2 }}>
                {originLabel ?? origin.name}
              </span>
              <span style={{ fontSize: 24, fontWeight: 700, color: accent, letterSpacing: 1.2 }}>
                {timeText}
              </span>
            </div>
            {chapterLabel && (
              <div style={{ fontSize: 13, color: "rgba(203,213,225,0.58)", letterSpacing: 2.2, marginTop: 3 }}>
                {chapterLabel}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 右上：唯一聚焦数据焦点 */}
      {showKpi && hud !== "none" && hud !== "minimal" && hud !== "diurnal" && (
        <div
          style={{
            position: "absolute",
            top: 38,
            right: 52,
            textAlign: "right",
            fontFamily: "Inter, 'Noto Sans SC', sans-serif",
            fontVariantNumeric: "tabular-nums",
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              alignItems: "center",
              gap: 10,
              marginBottom: 8,
            }}
          >
            <span style={{ fontSize: 14, color: "rgba(248,250,252,0.58)", letterSpacing: 2 }}>
              {kpiLabel}
            </span>
            {hud === "spread" && (
              <span
                style={{
                  padding: "2px 9px",
                  borderRadius: 999,
                  background: "rgba(15,23,42,0.72)",
                  border: `1px solid ${accent}66`,
                  color: "#F8FAFC",
                  fontSize: 13,
                  fontWeight: 700,
                  letterSpacing: 0.6,
                }}
              >
                {Math.round(spreadMin)} min
              </span>
            )}
          </div>
          <Odometer value={area} color={accent} size={62} />
          {kpiSub && (
            <div
              style={{
                marginTop: 10,
                fontSize: 18,
                fontWeight: 600,
                letterSpacing: 1.6,
                color: "rgba(248,250,252,0.82)",
              }}
            >
              {kpiSub}
            </div>
          )}
        </div>
      )}

      {/* 右下：极轻比例尺 */}
      {hud !== "none" && hud !== "minimal" && hud !== "diurnal" && scalePx > 14 && (
        <div
          style={{
            position: "absolute",
            right: 52,
            bottom: 34,
            color: "rgba(248,250,252,0.42)",
            fontSize: 13,
            fontFamily: "Inter, sans-serif",
          }}
        >
          <div
            style={{
              width: clamp(scalePx, 28, 180),
              height: 4,
              borderLeft: "1.5px solid rgba(248,250,252,0.65)",
              borderRight: "1.5px solid rgba(248,250,252,0.65)",
              borderBottom: "1.5px solid rgba(248,250,252,0.65)",
              opacity: 0.65,
            }}
          />
          <div style={{ textAlign: "center", marginTop: 4 }}>{scaleKm} km</div>
        </div>
      )}

      {dimNote && (
        <div
          style={{
            position: "absolute",
            left: "50%",
            bottom: 118,
            transform: "translateX(-50%)",
            fontSize: 15,
            letterSpacing: 1.2,
            color: "rgba(248,250,252,0.42)",
            whiteSpace: "nowrap",
          }}
        >
          {dimNote}
        </div>
      )}

      {hud === "diurnal" && diurnalOpacity > 0.01 && (
        <DiurnalBar manifest={manifest} origin={origin} hour={hour} accent={accent} opacity={diurnalOpacity} />
      )}
    </div>
  );
};

const ghostCache = new Map<string, HTMLCanvasElement>();
function getGhost(key: string, f: Uint16Array, w: number, h: number, rgb: RGB = [56, 189, 248]) {
  const hit = ghostCache.get(key);
  if (hit && hit.width === w && hit.height === h) return hit;
  const c = renderGhost(f, w, h, rgb);
  ghostCache.set(key, c);
  return c;
}

function renderGhost(f: Uint16Array, w: number, h: number, rgb: RGB = [56, 189, 248]) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const threshold = 3600;
  const feather = 26;
  const rimBand = 105;
  for (let y = 0; y < h; y++) {
    const vy = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const sec = sampleField(f, u, vy);
      if (sec >= SENTINEL) continue;
      const inMask = 1 - smoothstep(threshold - feather, threshold + feather, sec);
      if (inMask <= 0.005) continue;
      const rim = smoothstep(threshold - rimBand, threshold - feather * 0.4, sec) * inMask;
      const crispEdge = Math.pow(rim, 1.25);
      const a = inMask * 0.22 + crispEdge * 0.9;
      const j = (y * w + x) * 4;
      d[j] = Math.min(255, Math.round(rgb[0] + (255 - rgb[0]) * 0.55 * crispEdge));
      d[j + 1] = Math.min(255, Math.round(rgb[1] + (255 - rgb[1]) * 0.55 * crispEdge));
      d[j + 2] = Math.min(255, Math.round(rgb[2] + (255 - rgb[2]) * 0.55 * crispEdge));
      d[j + 3] = Math.round(clamp(a, 0, 0.96) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** 渲染指定时间带的高光叠加层（如 0–15min 温暖内核 或 45–60min 五环外沿） */
function renderTimeBandOverlay(
  fields: Uint16Array[],
  hourFloat: number,
  minSec: number,
  maxSec: number,
  rgb: RGB,
  ow: number,
  oh: number
): HTMLCanvasElement | null {
  if (!fields.length) return null;
  const off = document.createElement("canvas");
  off.width = ow;
  off.height = oh;
  const octx = off.getContext("2d")!;
  const img = octx.createImageData(ow, oh);
  const data = img.data;
  const soft = 90;
  for (let y = 0; y < oh; y++) {
    const vy = (y + 0.5) / oh;
    for (let x = 0; x < ow; x++) {
      const u = (x + 0.5) / ow;
      const sec = sampleSmoothHour(fields, hourFloat, u, vy);
      if (sec >= SENTINEL || sec < minSec - soft || sec > maxSec + soft) continue;
      const inLo = minSec <= 0 ? 1 : smoothstep(minSec - soft, minSec + soft, sec);
      const inHi = 1 - smoothstep(maxSec - soft, maxSec + soft, sec);
      const m = inLo * inHi;
      if (m <= 0.01) continue;
      const j = (y * ow + x) * 4;
      data[j] = rgb[0];
      data[j + 1] = rgb[1];
      data[j + 2] = rgb[2];
      data[j + 3] = Math.round(clamp(m * 0.65, 0, 0.8) * 255);
    }
  }
  octx.putImageData(img, 0, 0);
  return off;
}

/** 滚轮数字 */
export const Odometer: React.FC<{ value: number; color: string; size?: number }> = ({
  value,
  color,
  size = 60,
}) => {
  const str = Math.round(value).toLocaleString("en-US");
  const chars = [...str];
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "flex-end",
        alignItems: "flex-end",
        fontFamily: "Inter, sans-serif",
        fontVariantNumeric: "tabular-nums",
        fontWeight: 800,
        fontSize: size,
        lineHeight: 0.92,
        color,
        letterSpacing: -1,
      }}
    >
      {chars.map((ch, i) => {
        if (ch < "0" || ch > "9") {
          return (
            <span key={i} style={{ opacity: 0.8, fontSize: size * 0.72, paddingBottom: size * 0.06 }}>
              {ch}
            </span>
          );
        }
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              width: size * 0.62,
              height: size,
              overflow: "hidden",
              position: "relative",
            }}
          >
            <span
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                width: "100%",
                transform: `translateY(${-Number(ch) * 10}%)`,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
              }}
            >
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                <span key={n} style={{ height: size, lineHeight: `${size}px` }}>
                  {n}
                </span>
              ))}
            </span>
          </span>
        );
      })}
      <span
        style={{
          fontSize: size * 0.34,
          fontWeight: 500,
          marginLeft: 10,
          paddingBottom: size * 0.08,
          color: "rgba(248,250,252,0.72)",
        }}
      >
        km²
      </span>
    </div>
  );
};

/** 底部 24h 呼吸曲线 + 色带 + 播放头 */
const DiurnalBar: React.FC<{
  manifest: BeijingManifest;
  origin: Origin;
  hour: number;
  accent: string;
  opacity?: number;
}> = ({ manifest, origin, hour, accent, opacity = 1 }) => {
  const W = 1080;
  const H = 76;
  const padL = 6;
  const padR = 6;
  const values = Array.from({ length: 24 }, (_, h) => origin.areas_24[h][5]);
  const max = Math.max(...values);
  const min = Math.min(...values);
  const xs = (h: number) => padL + (h / 23) * (W - padL - padR);
  const ys = (v: number) => H - 8 - ((v - min) / (max - min || 1)) * (H - 22);
  const pts = values.map((v, h) => `${xs(h)},${ys(v)}`).join(" ");
  const hh = ((hour % 24) + 24) % 24;
  const curX = xs(hh);
  const curV = areaAt(origin, hh, 60);
  const curY = ys(curV);

  const colorAt = (h: number) => {
    const d = manifest.diurnal_delay[h];
    const mix = Math.max(0, Math.min(1, (d - 1.15) / 0.75));
    if (mix < 0.5) {
      const t = mix * 2;
      return `rgb(${Math.round(56 + (245 - 56) * t)},${Math.round(189 + (158 - 189) * t)},${Math.round(248 + (11 - 248) * t)})`;
    }
    const t = (mix - 0.5) * 2;
    return `rgb(${Math.round(245 + (248 - 245) * t)},${Math.round(158 + (104 - 158) * t)},${Math.round(11 + (116 - 11) * t)})`;
  };

  return (
    <div
      style={{
        position: "absolute",
        left: "50%",
        bottom: 26,
        transform: `translate3d(-50%, ${((1 - clamp(opacity, 0, 1)) * 18).toFixed(2)}px, 0)`,
        opacity: clamp(opacity, 0, 1),
        width: W,
        fontFamily: "Inter, sans-serif",
        fontVariantNumeric: "tabular-nums",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 2, padding: "0 6px" }}>
        <span style={{ fontSize: 13, letterSpacing: 2.5, color: "rgba(248,250,252,0.52)" }}>
          {origin.name} 24 小时 · 1 小时可达面积
        </span>
        <span style={{ fontSize: 22, fontWeight: 800, color: accent }}>
          {String(Math.floor(hh)).padStart(2, "0")}:{String(Math.floor((hh % 1) * 60)).padStart(2, "0")}
        </span>
      </div>
      <svg width={W} height={H} style={{ display: "block", overflow: "visible" }}>
        <defs>
          <linearGradient id="diurnalFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accent} stopOpacity={0.24} />
            <stop offset="100%" stopColor={accent} stopOpacity={0.01} />
          </linearGradient>
        </defs>
        <polygon points={`${padL},${H - 4} ${pts} ${W - padR},${H - 4}`} fill="url(#diurnalFill)" />
        {values.slice(0, 23).map((_, h) => (
          <line
            key={h}
            x1={xs(h)}
            y1={H - 4}
            x2={xs(h + 1)}
            y2={H - 4}
            stroke={colorAt(h)}
            strokeWidth={3}
            strokeLinecap="round"
          />
        ))}
        <polyline points={pts} fill="none" stroke="rgba(248,250,252,0.58)" strokeWidth={1.4} />
        <line x1={curX} y1={4} x2={curX} y2={H - 2} stroke="rgba(248,250,252,0.55)" strokeWidth={1} strokeDasharray="2 3" />
        <circle cx={curX} cy={curY} r={5} fill="#fff" />
        <circle cx={curX} cy={curY} r={10} fill="none" stroke={accent} strokeOpacity={0.5} strokeWidth={1.5} />
        {[0, 6, 12, 18, 23].map((t) => (
          <text key={t} x={xs(t)} y={H + 12} fill="rgba(248,250,252,0.42)" fontSize={11} textAnchor="middle">
            {String(t).padStart(2, "0")}:00
          </text>
        ))}
      </svg>
    </div>
  );
};
