import { staticFile } from "remotion";
import type { Origin } from "./types";

export const GRID = 384;
export const UNREACHABLE = 65535;
/** 场里 >= 此值表示不可达（与 web 端一致） */
export const SENTINEL = 40000;

const fieldCache = new Map<string, Promise<Uint16Array>>();

export function fieldKey(originId: string, hour: number) {
  return `${originId}_${String(hour).padStart(2, "0")}`;
}

/**
 * 读取 384×384 16bit 秒数场。
 * PNG 只有 8bit RGB：sec = R*256 + G；65535 → 不可达。
 */
export function loadField(originId: string, hour: number): Promise<Uint16Array> {
  const key = fieldKey(originId, hour);
  const hit = fieldCache.get(key);
  if (hit) return hit;
  const p = (async () => {
    const img = new Image();
    img.src = staticFile(`ep01/fields/${key}.png`);
    await img.decode();
    const c = document.createElement("canvas");
    c.width = GRID;
    c.height = GRID;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, GRID, GRID).data;
    const raw = new Uint16Array(GRID * GRID);
    for (let i = 0; i < raw.length; i++) raw[i] = d[i * 4] * 256 + d[i * 4 + 1];
    return denoise(raw);
  })();
  fieldCache.set(key, p);
  return p;
}

/**
 * 显示前清理量化噪点：
 * 1) 删除面积 < 5 格的孤立可达小岛（高速触角是连通长条，不受影响）；
 * 2) 填补被 7 个以上可达邻格包围的孤立空洞。
 * 仅影响渲染，不改变 manifest 的任何数字。
 */
function denoise(raw: Uint16Array): Uint16Array {
  const N = GRID * GRID;
  const v = raw.slice();
  const reach = new Uint8Array(N);
  for (let i = 0; i < N; i++) reach[i] = v[i] < SENTINEL ? 1 : 0;

  const seen = new Uint8Array(N);
  const stack: number[] = [];
  for (let start = 0; start < N; start++) {
    if (!reach[start] || seen[start]) continue;
    stack.length = 0;
    stack.push(start);
    seen[start] = 1;
    const comp: number[] = [];
    while (stack.length) {
      const idx = stack.pop()!;
      comp.push(idx);
      const x = idx % GRID;
      const y = (idx / GRID) | 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= GRID || ny >= GRID) continue;
          const ni = ny * GRID + nx;
          if (reach[ni] && !seen[ni]) {
            seen[ni] = 1;
            stack.push(ni);
          }
        }
      }
    }
    if (comp.length < 5) {
      for (const idx of comp) {
        v[idx] = UNREACHABLE;
        reach[idx] = 0;
      }
    }
  }

  for (let pass = 0; pass < 2; pass++) {
    const fill: number[] = [];
    for (let y = 1; y < GRID - 1; y++) {
      for (let x = 1; x < GRID - 1; x++) {
        const i = y * GRID + x;
        if (reach[i]) continue;
        let cnt = 0;
        let sum = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const ni = i + dy * GRID + dx;
            if (reach[ni]) {
              cnt++;
              sum += v[ni];
            }
          }
        }
        if (cnt >= 7) fill.push(i, Math.round(sum / cnt));
      }
    }
    for (let k = 0; k < fill.length; k += 2) {
      v[fill[k]] = fill[k + 1];
      reach[fill[k]] = 1;
    }
  }
  return v;
}

/** 双线性采样（与 web 端 sampleSecInterior 同逻辑：跳过不可达邻点）。 */
export function sampleField(v: Uint16Array, u: number, vy: number): number {
  const p = u * GRID - 0.5;
  const q = vy * GRID - 0.5;
  const i0 = Math.floor(p);
  const j0 = Math.floor(q);
  const fx = Math.min(1, Math.max(0, p - i0));
  const fy = Math.min(1, Math.max(0, q - j0));
  const at = (i: number, j: number) => {
    const ii = i < 0 ? 0 : i >= GRID ? GRID - 1 : i;
    const jj = j < 0 ? 0 : j >= GRID ? GRID - 1 : j;
    return v[jj * GRID + ii];
  };
  const s00 = at(i0, j0);
  const s10 = at(i0 + 1, j0);
  const s01 = at(i0, j0 + 1);
  const s11 = at(i0 + 1, j0 + 1);
  let w00 = s00 < SENTINEL ? (1 - fx) * (1 - fy) : 0;
  let w10 = s10 < SENTINEL ? fx * (1 - fy) : 0;
  let w01 = s01 < SENTINEL ? (1 - fx) * fy : 0;
  let w11 = s11 < SENTINEL ? fx * fy : 0;
  const wsum = w00 + w10 + w01 + w11;
  if (wsum < 0.35) return UNREACHABLE;
  return (s00 * w00 + s10 * w10 + s01 * w01 + s11 * w11) / wsum;
}

/**
 * 四点单调三次埃尔米特插值（Monotone Cubic Hermite / Fritsch-Carlson）：
 * - 严格经过每个整点真实值（静止整点零偏差）；
 * - 跨整点速度完全连续（彻底消除 smoothstep 每整点停顿再加速的“抽搐感”）；
 * - 单调保形，绝不产生过冲或鬼影，让 24h 城市呼吸如液态水波般丝滑。
 */
const EDGE_EXTRAPOLATE_SEC = 4800;

export function sampleSmoothHour(
  fields: Uint16Array[],
  hourFloat: number,
  u: number,
  vy: number
): number {
  const h = ((hourFloat % 24) + 24) % 24;
  const h0 = Math.floor(h) % 24;
  const f = h - Math.floor(h);

  if (f < 1e-4) return sampleField(fields[h0], u, vy);
  if (f > 1 - 1e-4) return sampleField(fields[(h0 + 1) % 24], u, vy);

  const hm1 = (h0 + 23) % 24;
  const hp1 = (h0 + 1) % 24;
  const hp2 = (h0 + 2) % 24;

  const s0 = sampleField(fields[hm1], u, vy);
  const s1 = sampleField(fields[h0], u, vy);
  const s2 = sampleField(fields[hp1], u, vy);
  const s3 = sampleField(fields[hp2], u, vy);

  if (s1 >= SENTINEL && s2 >= SENTINEL) {
    return UNREACHABLE;
  }

  const y0 = s0 >= SENTINEL ? EDGE_EXTRAPOLATE_SEC : s0;
  const y1 = s1 >= SENTINEL ? EDGE_EXTRAPOLATE_SEC : s1;
  const y2 = s2 >= SENTINEL ? EDGE_EXTRAPOLATE_SEC : s2;
  const y3 = s3 >= SENTINEL ? EDGE_EXTRAPOLATE_SEC : s3;

  // 各段差分
  const d0 = y1 - y0;
  const d1 = y2 - y1;
  const d2 = y3 - y2;

  // Fritsch-Carlson 单调切线：同号时取调和/均值连续斜率，拐点处平滑归零
  let m1 = d0 * d1 > 0 ? (2 * d0 * d1) / (d0 + d1) : 0;
  let m2 = d1 * d2 > 0 ? (2 * d1 * d2) / (d1 + d2) : 0;

  // 限制斜率防过冲
  if (Math.abs(d1) < 1e-3) {
    m1 = 0;
    m2 = 0;
  } else {
    const a = m1 / d1;
    const b = m2 / d1;
    const r2 = a * a + b * b;
    if (r2 > 9) {
      const tau = 3 / Math.sqrt(r2);
      m1 = tau * a * d1;
      m2 = tau * b * d1;
    }
  }

  const f2 = f * f;
  const f3 = f2 * f;
  const h00 = 2 * f3 - 3 * f2 + 1;
  const h10 = f3 - 2 * f2 + f;
  const h01 = -2 * f3 + 3 * f2;
  const h11 = f3 - f2;

  return h00 * y1 + h10 * m1 + h01 * y2 + h11 * m2;
}

export function samplePair(
  a: Uint16Array,
  b: Uint16Array,
  u: number,
  vy: number,
  frac: number
): number {
  const sa = sampleField(a, u, vy);
  const sb = sampleField(b, u, vy);
  if (frac <= 0.001) return sa;
  if (frac >= 0.999) return sb;
  if (sa >= SENTINEL && sb >= SENTINEL) return UNREACHABLE;
  const aEff = sa >= SENTINEL ? EDGE_EXTRAPOLATE_SEC : sa;
  const bEff = sb >= SENTINEL ? EDGE_EXTRAPOLATE_SEC : sb;
  const s = frac * frac * (3 - 2 * frac);
  return aEff + (bEff - aEff) * s;
}

export const HOUR_XS = [0, 10, 20, 30, 40, 50, 60];

export function areaAtHour(origin: Origin, hour: number, spreadMin: number) {
  const rings = origin.areas_24[Math.max(0, Math.min(23, hour))];
  const ys = [0, ...rings];
  for (let i = 1; i < HOUR_XS.length; i++) {
    if (spreadMin <= HOUR_XS[i]) {
      const f = (spreadMin - HOUR_XS[i - 1]) / (HOUR_XS[i] - HOUR_XS[i - 1]);
      return ys[i - 1] + (ys[i] - ys[i - 1]) * f;
    }
  }
  return rings[rings.length - 1];
}

/** 分时面积（小时小数插值），单位 km²。 */
export function areaAt(origin: Origin, hourFloat: number, spreadMin: number) {
  const h = ((hourFloat % 24) + 24) % 24;
  const h0 = Math.floor(h) % 24;
  const h1 = (h0 + 1) % 24;
  const f = h - Math.floor(h);
  return areaAtHour(origin, h0, spreadMin) * (1 - f) + areaAtHour(origin, h1, spreadMin) * f;
}

export function delayAt(diurnal: number[], hourFloat: number) {
  const h = ((hourFloat % 24) + 24) % 24;
  const h0 = Math.floor(h) % 24;
  const h1 = (h0 + 1) % 24;
  const f = h - Math.floor(h);
  return diurnal[h0] * (1 - f) + diurnal[h1] * f;
}

/** 与 web/index.html 完全一致：延时 → 拥堵色系混合系数。 */
export function rushMixAt(diurnal: number[], hourFloat: number) {
  const delay = delayAt(diurnal, hourFloat);
  return Math.max(0, Math.min(1, (delay - 1.15) / 0.75));
}
