import { STAGE_H, STAGE_W } from "./geo";

export const CAMERA_PERSPECTIVE = 1400;

export type Camera3D = {
  scale: number;
  pan: [number, number];
  /** 向后仰倾角（度），0 = 正俯视，36 = 纪录片低空斜视沙盘 */
  pitch: number;
  /** 平面旋转偏航（度） */
  yaw: number;
};

/**
 * 随 pitch / yaw 动态计算的满屏透视补偿缩放，
 * 确保大倾角斜视时地图远端梯形完全覆盖 1920×1080 视口，不露左右黑边。
 */
export function overscanScale(pitch: number, yaw: number): number {
  const p = Math.abs(pitch);
  const y = Math.abs(yaw);
  if (p < 0.01 && y < 0.01) return 1;
  return 1 + (p / 36) * 0.42 + (y / 10) * 0.14;
}

/**
 * 与 CSS transform:
 *   scale(overscan) perspective(CAMERA_PERSPECTIVE) rotateX(pitch) rotateZ(yaw)
 * (transform-origin: 50% 50%)
 * 叠加 canvas 内 2D 镜头数学 100% 等价的 3D -> 2D 屏幕坐标投影。
 */
export function projectStageToScreen(
  stageX: number,
  stageY: number,
  cam: Camera3D,
  perspective = CAMERA_PERSPECTIVE
): [number, number] {
  // 1) Canvas 内部的 2D 缩放与平移（以屏幕中心为原点）
  const cx = (stageX - STAGE_W / 2) * cam.scale + cam.pan[0];
  const cy = (stageY - STAGE_H / 2) * cam.scale + cam.pan[1];

  // 2) CSS rotateZ(yaw)
  const rz = (cam.yaw * Math.PI) / 180;
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  const x1 = cx * cz - cy * sz;
  const y1 = cx * sz + cy * cz;

  // 3) CSS rotateX(pitch)
  const rx = (cam.pitch * Math.PI) / 180;
  const cosX = Math.cos(rx);
  const sinX = Math.sin(rx);
  const x2 = x1;
  const y2 = y1 * cosX;
  const z2 = y1 * sinX;

  // 4) CSS perspective(P) + 外层 overscan scale
  const denom = Math.max(120, perspective - z2);
  const f = (perspective / denom) * overscanScale(cam.pitch, cam.yaw);
  return [STAGE_W / 2 + x2 * f, STAGE_H / 2 + y2 * f];
}

export function cssTransformForCamera(cam: Camera3D, perspective = CAMERA_PERSPECTIVE): string {
  if (Math.abs(cam.pitch) < 0.01 && Math.abs(cam.yaw) < 0.01) {
    return "none";
  }
  const os = overscanScale(cam.pitch, cam.yaw);
  return `scale(${os.toFixed(4)}) perspective(${perspective}px) rotateX(${cam.pitch.toFixed(3)}deg) rotateZ(${cam.yaw.toFixed(3)}deg)`;
}
