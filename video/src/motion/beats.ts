import { spring } from "remotion";
import { clamp } from "../ep01/geo";
import { FPS, TIMELINE } from "../ep01/timeline";

/**
 * 精准查找某条配音里某个关键词（如 "上班"、"小汤山"、"五环"）首次念出的相对幕内秒数。
 * 彻底告别手猜偏移量：就算重录 TTS，所有微动效依然毫秒级自动卡在准确字眼上！
 */
export function wordSec(clipId: string, phrase: string, actStartSec: number, fallbackOffset = 0): number {
  const clip = TIMELINE.clipById[clipId];
  if (!clip) return fallbackOffset;
  const words = clip.words;
  if (!words.length || !phrase) return clip.startSec - actStartSec + fallbackOffset;

  // 拼接字流查找短语起始索引
  let joined = "";
  const charToWordIdx: number[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i].word;
    for (let k = 0; k < w.length; k++) {
      joined += w[k];
      charToWordIdx.push(i);
    }
  }
  const pos = joined.indexOf(phrase);
  if (pos >= 0) {
    const wi = charToWordIdx[pos];
    return words[wi].startTime - actStartSec;
  }
  return clip.startSec - actStartSec + fallbackOffset;
}

/** 基于幕内局部秒 t 的物理弹簧进度（0..1），用于卡片入场、高亮缩放与状态切换 */
export function springAt(
  t: number,
  triggerSec: number,
  config: { damping?: number; stiffness?: number; mass?: number } = {}
): number {
  if (t < triggerSec) return 0;
  const frame = Math.max(0, (t - triggerSec) * FPS);
  return spring({
    fps: FPS,
    frame,
    config: {
      damping: config.damping ?? 18,
      stiffness: config.stiffness ?? 170,
      mass: config.mass ?? 0.85,
    },
  });
}

/** 平滑进出时间窗口不透明度（0..1） */
export function windowFade(t: number, start: number, end: number, fadeIn = 0.35, fadeOut = 0.38): number {
  if (t < start || t > end) return 0;
  return clamp((t - start) / fadeIn, 0, 1) * clamp((end - t) / fadeOut, 0, 1);
}
