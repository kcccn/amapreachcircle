import type { Origin } from "../ep01/types";
import { STAGE_H, STAGE_W, projectX, projectY, viewForOrigin } from "../ep01/geo";
import { projectStageToScreen } from "../ep01/geo3d";
import type { Cam } from "../cw4/cam";

type XY = [number, number];

/** 与 CWStage 一致的防露边缩放（CWStage 内部会把 scale 抬到这个下限） */
const safeScale = (c: Cam) => Math.max(c.scale, 1 + Math.abs(c.pan[0]) / (STAGE_W * 0.48) + Math.abs(c.pan[1]) / (STAGE_H * 0.48) + 0.04);

/** 地图上一点在屏幕上的位置（用于注解箭头） */
export function toScreen(base: Origin, wgs: XY, cam: Cam): XY {
  const v = viewForOrigin(base);
  return projectStageToScreen(projectX(v, wgs[0]), projectY(v, wgs[1]), { ...cam, scale: safeScale(cam) });
}
