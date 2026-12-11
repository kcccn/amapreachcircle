import beatsRaw from "../commute_wars/beats.json";

type Beat = { t: number; frame: number; part: "A" | "B"; downbeat: boolean; barPos: number };
const RAW = beatsRaw as unknown as { fps: number; totalFrames: number; beats: Beat[]; energy: number[]; bass: number[] };

export const FPS = RAW.fps;
export const TOTAL = RAW.totalFrames;
export const BEATS = RAW.beats.map((b) => b.frame);
export const DOWN = RAW.beats.filter((b) => b.downbeat).map((b) => b.frame);
export const ENERGY = RAW.energy;
export const BASS = RAW.bass;

/** 断言帧号是强拍（写错切点时 Studio 直接报错，杜绝「差几帧」） */
export function db(frame: number): number {
  if (!DOWN.includes(frame)) throw new Error(`cw4: ${frame} is not a downbeat`);
  return frame;
}
/** 断言帧号是拍点 */
export function bt(frame: number): number {
  if (!BEATS.includes(frame)) throw new Error(`cw4: ${frame} is not a beat`);
  return frame;
}
export const beatsIn = (a: number, b: number) => BEATS.filter((f) => f >= a && f < b);
export const downIn = (a: number, b: number) => DOWN.filter((f) => f >= a && f < b);

/** 最近一次拍点之后的指数衰减脉冲 */
export function pulse(frame: number, list: number[] = BEATS, decay = 6): number {
  let last = -1;
  for (const f of list) {
    if (f <= frame) last = f;
    else break;
  }
  if (last < 0) return 0;
  return Math.exp(-(frame - last) / decay);
}

/** 若干「冲击帧」的叠加衰减（用于震屏 / 闪白 / punch） */
export function hitEnv(frame: number, hits: number[], decay = 5, len = 18): number {
  let v = 0;
  for (const h of hits) {
    const d = frame - h;
    if (d >= 0 && d < len) v = Math.max(v, Math.exp(-d / decay));
  }
  return v;
}

export function shake(frame: number, hits: { at: number; amp: number }[], len = 14) {
  let x = 0;
  let y = 0;
  for (const h of hits) {
    const d = frame - h.at;
    if (d < 0 || d >= len) continue;
    const k = h.amp * Math.pow(1 - d / len, 2);
    x += Math.sin(d * 2.7 + h.at) * k;
    y += Math.cos(d * 3.3 + h.at * 0.7) * k;
  }
  return { x, y };
}

/* 字体：@fontsource/noto-sans-sc（OFL，npm 本地打包），在 CW4Root 中引入 900 字重 */
export const FONT = "'Noto Sans SC', sans-serif";
