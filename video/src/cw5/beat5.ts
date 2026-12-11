import raw from "./beats5.json";

/**
 * v5 节拍网格（scripts/cw5_beats.py 从 BGM 实测 onset 拟合）。
 * A 段 0–2997：135.01 BPM；钢琴段 3011–3330 自由节奏（用 B 网格向前外推）；B 段 3330 起：135.0 BPM。
 */
type Beat = { t: number; frame: number; down: boolean; part: "A" | "B" };
const R = raw as unknown as {
  totalFrames: number;
  boom: number;
  B: { period: number };
  beats: Beat[];
  accents: { frame: number; strength: number }[];
};

export const TOTAL = R.totalFrames;
export const BOOM = R.boom;
export const BEATS = R.beats.map((b) => b.frame);
export const DOWN = R.beats.filter((b) => b.down).map((b) => b.frame);
export const ACCENTS = R.accents.map((a) => a.frame);

/** 钢琴段的「虚拟强拍」：从 BOOM 按 B 段小节长度往前推 k 小节 */
export const PIANO_BARS = [5, 4, 3, 2, 1].map((k) => Math.round(R.boom - R.B.period * 4 * k));

/** 断言是强拍 */
export function db(frame: number): number {
  if (!DOWN.includes(frame) && !PIANO_BARS.includes(frame)) throw new Error(`cw5: ${frame} is not a downbeat`);
  return frame;
}
/** 断言是拍点 */
export function bt(frame: number): number {
  if (!BEATS.includes(frame) && !PIANO_BARS.includes(frame)) throw new Error(`cw5: ${frame} is not a beat`);
  return frame;
}
export const beatsIn = (a: number, b: number) => BEATS.filter((f) => f >= a && f < b);
export const downIn = (a: number, b: number) => DOWN.filter((f) => f >= a && f < b);
/** 第 n 个拍点（从 frame a 起算，n=0 为 a 本身或其后第一个拍） */
export const beatAfter = (a: number, n: number) => BEATS.filter((f) => f >= a)[n];
/** 当前帧所处的拍序号（相对 a），用于「每拍一切」 */
export const beatIndex = (f: number, a: number) => BEATS.filter((x) => x >= a && x <= f).length - 1;
