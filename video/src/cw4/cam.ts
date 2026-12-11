import type { Origin } from "../ep01/types";
import { STAGE_H, STAGE_W, clamp, projectX, projectY, viewForOrigin } from "../ep01/geo";

type XY = [number, number];

/** 让 wgs 点落在屏幕中心（再加屏幕偏移 off）的 cameraPan */
export function focusPan(origin: Origin, wgs: XY, scale: number, off: XY = [0, 0]): XY {
  const v = viewForOrigin(origin);
  const x = projectX(v, wgs[0]);
  const y = projectY(v, wgs[1]);
  return [-(x - STAGE_W / 2) * scale + off[0], -(y - STAGE_H / 2) * scale + off[1]];
}

export type Cam = { scale: number; pitch: number; yaw: number; pan: XY };

export const lerpCam = (a: Cam, b: Cam, t: number): Cam => {
  const k = clamp(t, 0, 1);
  const l = (x: number, y: number) => x + (y - x) * k;
  return {
    scale: l(a.scale, b.scale),
    pitch: l(a.pitch, b.pitch),
    yaw: l(a.yaw, b.yaw),
    pan: [l(a.pan[0], b.pan[0]), l(a.pan[1], b.pan[1])],
  };
};

/** 关键帧镜头轨：[{f, cam, ease}]，ease 作用于进入该关键帧的那一段 */
export function camTrack(frame: number, keys: { f: number; cam: Cam; ease?: (t: number) => number }[]): Cam {
  if (frame <= keys[0].f) return keys[0].cam;
  for (let i = 1; i < keys.length; i++) {
    if (frame <= keys[i].f) {
      const a = keys[i - 1];
      const b = keys[i];
      const t = (frame - a.f) / Math.max(1, b.f - a.f);
      return lerpCam(a.cam, b.cam, (b.ease ?? easeInOutCubic)(t));
    }
  }
  return keys[keys.length - 1].cam;
}

export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
export const easeInExpo = (t: number) => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10));
/** 急推→顿住：前 35% 完成 90% 位移 */
export const snap = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 5);
export const linear = (t: number) => t;
