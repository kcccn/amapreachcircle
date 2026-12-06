import timingJson from "../data/timing_v2.json";

export type V2Line = {
  file: string;
  text: string;
  rel_start: number;
  duration: number;
  pause_after: number;
};
export type V2Section = {
  start_sec: number;
  duration_sec: number;
  frames: number;
  lines: V2Line[];
};

export const FPS = timingJson.fps;
export const SECTIONS = timingJson.sections as Record<string, V2Section>;
export const TOTAL_FRAMES = timingJson.total_frames;

export const sec2f = (s: number) => Math.round(s * FPS);

/** 一段时间内的镜头窗口（帧），相对章节开头。 */
export type Slot = { startF: number; endF: number; frames: number };

export function slotOf(startSec: number, endSec: number): Slot {
  const startF = sec2f(startSec);
  const endF = Math.max(startF + 1, sec2f(endSec));
  return { startF, endF, frames: endF - startF };
}

/**
 * 把某一行的旁白时间均分给一组城市：每城拿到 duration/n，
 * 组内最后一城额外吃掉该行的 pause_after（定格停留）。
 */
export function groupSlots(sec: V2Section, lineIdx: number, count: number): Slot[] {
  const line = sec.lines[lineIdx];
  const per = line.duration / count;
  return Array.from({ length: count }, (_, i) => {
    const a = line.rel_start + i * per;
    const b = line.rel_start + (i + 1) * per + (i === count - 1 ? line.pause_after : 0);
    return slotOf(a, b);
  });
}

/**
 * 按旁白里城市名出现的位置切分一组城市的时间窗：
 * 城名被念到时，对应的城刚好在画面上，避免「字幕在说上海、画面是深圳」。
 * 未在旁白里出现的城市平均插在相邻两城之间。
 */
export function mentionSlots(sec: V2Section, lineIdx: number, names: string[]): Slot[] {
  const line = sec.lines[lineIdx];
  const n = names.length;
  const endSec = line.rel_start + line.duration + line.pause_after;
  const marks = names.map((nm) => {
    const k = line.text.indexOf(nm);
    return k < 0 ? null : line.rel_start + (k / Math.max(1, line.text.length)) * line.duration;
  });
  const starts: number[] = [];
  for (let i = 0; i < n; i++) {
    let t = marks[i];
    if (t == null) {
      const prev = i > 0 ? starts[i - 1] : line.rel_start;
      const next = i + 1 < n && marks[i + 1] != null ? (marks[i + 1] as number) : endSec;
      t = prev + (next - prev) * 0.5;
    }
    starts.push(Math.max(line.rel_start, t - 0.3));
  }
  for (let i = 1; i < n; i++) starts[i] = Math.max(starts[i], starts[i - 1] + 1.0);
  return names.map((_, i) => slotOf(starts[i], i + 1 < n ? starts[i + 1] : endSec));
}

/** 蔓延帧数：占镜头 60%，夹在 [1.2s, 6.5s] 之间，剩下的都留给 60 分钟定格停留。 */
export function spreadFrames(frames: number): number {
  const s = Math.round(frames * 0.6);
  return Math.min(sec2f(6.5), Math.max(sec2f(1.2), s));
}

/** 一组城市铺满 [fromSec, toSec]（用于章节开头的 60 分钟剪影快闪）。 */
export function evenSlots(fromSec: number, toSec: number, count: number): Slot[] {
  const per = (toSec - fromSec) / count;
  return Array.from({ length: count }, (_, i) =>
    slotOf(fromSec + i * per, fromSec + (i + 1) * per)
  );
}
