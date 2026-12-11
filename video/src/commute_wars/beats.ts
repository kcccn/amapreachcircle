import beatsRaw from "./beats.json";

export interface BeatEntry {
  t: number;
  frame: number;
  part: "A" | "B";
  downbeat: boolean;
  barPos: number;
}

export interface BeatsData {
  fps: number;
  bpm: number;
  beatSec: number;
  totalSec: number;
  totalFrames: number;
  cuts: {
    partAEndSec: number;
    gapSec: number;
    partBStartSec: number;
    pianoBoomSec: number;
    tailSec: number;
  };
  acts: {
    prologue: { startFrame: number; endFrame: number };
    act1_huitian: { startFrame: number; endFrame: number };
    act2_dinner: { startFrame: number; endFrame: number };
    act3_airport: {
      startFrame: number;
      pianoInFrame: number;
      boomFrame: number;
      endFrame: number;
    };
    act4_finale: { startFrame: number; endFrame: number };
  };
  beats: BeatEntry[];
  energy: number[];
  bass: number[];
}

export const BEATS = beatsRaw as BeatsData;
export const CW_FPS = BEATS.fps;
export const CW_TOTAL_FRAMES = BEATS.totalFrames;
export const CW_ACTS = BEATS.acts;

const BEAT_FRAMES = BEATS.beats.map((b) => b.frame);
const DOWNBEAT_FRAMES = BEATS.beats.filter((b) => b.downbeat).map((b) => b.frame);

/** Sharp exponential beat pulse (1.0 on beat, decays over ~7 frames). */
export function getBeatPulse(frame: number, decayFrames = 6.5): number {
  let lo = 0;
  let hi = BEAT_FRAMES.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (BEAT_FRAMES[mid] <= frame) {
      idx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (idx < 0) return 0;
  const dt = frame - BEAT_FRAMES[idx];
  if (dt > decayFrames * 3) return 0;
  return Math.exp(-dt / decayFrames);
}

/** Downbeat (bar start) strong pulse. */
export function getDownbeatPulse(frame: number, decayFrames = 9): number {
  let lo = 0;
  let hi = DOWNBEAT_FRAMES.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (DOWNBEAT_FRAMES[mid] <= frame) {
      idx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (idx < 0) return 0;
  const dt = frame - DOWNBEAT_FRAMES[idx];
  if (dt > decayFrames * 3) return 0;
  return Math.exp(-dt / decayFrames);
}

export function getEnergy(frame: number): number {
  const i = Math.max(0, Math.min(BEATS.energy.length - 1, Math.round(frame)));
  return BEATS.energy[i] ?? 0;
}

export function getBass(frame: number): number {
  const i = Math.max(0, Math.min(BEATS.bass.length - 1, Math.round(frame)));
  return BEATS.bass[i] ?? 0;
}

/** Deterministic camera shake driven by an impact frame & intensity. */
export function getImpactShake(
  frame: number,
  impactFrame: number,
  amplitudePx = 12,
  durationFrames = 14
): { x: number; y: number } {
  const dt = frame - impactFrame;
  if (dt < 0 || dt > durationFrames) return { x: 0, y: 0 };
  const decay = Math.exp(-dt / (durationFrames * 0.32));
  const x = Math.sin(dt * 3.7) * amplitudePx * decay;
  const y = Math.cos(dt * 5.1) * amplitudePx * 0.72 * decay;
  return { x, y };
}
