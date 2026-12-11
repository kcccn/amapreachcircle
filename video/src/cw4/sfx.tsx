import React from "react";
import { Audio, Sequence, staticFile } from "remotion";

export type SfxName =
  | "tick_hi"
  | "tick_lo"
  | "key_type"
  | "stopwatch"
  | "whoosh_s"
  | "whoosh_l"
  | "swipe_blur"
  | "sub_boom"
  | "metal_impact"
  | "glitch"
  | "riser_2bar"
  | "riser_1bar"
  | "reverse_suck"
  | "shockwave"
  | "stamp"
  | "strike"
  | "spark"
  | "plane_flyby"
  | "ping"
  | "hit"
  | "chime"
  | "wechat_pop";

const LEN: Record<SfxName, number> = {
  tick_hi: 4,
  tick_lo: 4,
  key_type: 3,
  stopwatch: 8,
  whoosh_s: 14,
  whoosh_l: 32,
  swipe_blur: 9,
  sub_boom: 45,
  metal_impact: 42,
  glitch: 12,
  riser_2bar: 105,
  riser_1bar: 52,
  reverse_suck: 24,
  shockwave: 50,
  stamp: 17,
  strike: 9,
  spark: 29,
  plane_flyby: 80,
  ping: 28,
  hit: 17,
  chime: 70,
  wechat_pop: 15,
};

export type Cue = { at: number; s: SfxName; v?: number; rate?: number };

/** 让声音「结束」在 end 帧（用于 riser / reverse_suck 对准强拍） */
export const endAt = (end: number, s: SfxName, v?: number): Cue => ({ at: end - LEN[s], s, v });

export const SfxTrack: React.FC<{ cues: Cue[] }> = ({ cues }) => (
  <>
    {cues.map((c, i) => (
      <Sequence key={`${c.s}-${c.at}-${i}`} from={Math.max(0, Math.round(c.at))} durationInFrames={LEN[c.s] + 6} layout="none">
        <Audio src={staticFile(`cw4/sfx/${c.s}.wav`)} volume={c.v ?? 0.6} playbackRate={c.rate ?? 1} />
      </Sequence>
    ))}
  </>
);
