import "@fontsource/noto-sans-sc/900.css";
import React from "react";
import { Audio, Sequence, staticFile } from "remotion";
import { SfxTrack, type Cue } from "../cw4/sfx";
import { P1Hook, p1Cues } from "./P1Hook";
import { P2Levels, p2Cues } from "./P2Levels";
import { P3Breath, p3Cues } from "./P3Breath";
import { P4aHuitian, p4aCues } from "./P4aHuitian";
import { P4bDinner, p4bCues } from "./P4bDinner";
import { P5Airport, p5Cues } from "./P5Airport";
import { P6Toy, p6Cues } from "./P6Toy";

/** 段落边界（v5 实测节拍网格上的强拍） */
export const SEG5 = {
  p1: [0, 467],
  p2: [467, 1160],
  p3: [1160, 1693],
  p4a: [1693, 2333],
  p4b: [2333, 2997],
  p5: [2997, 4077],
  p6: [4077, 5138],
} as const;

const ALL_CUES: Cue[] = [...p1Cues, ...p2Cues, ...p3Cues, ...p4aCues, ...p4bCues, ...p5Cues, ...p6Cues];

/** 重拍：BGM 在重拍前 2 帧让出 −3 dB，重拍后 10 帧回弹（让音效「砸」出来） */
const HEAVY = ALL_CUES.filter((c) => c.s === "sub_boom" || c.s === "metal_impact").map((c) => Math.round(c.at));
const duck = (f: number) => {
  let g = 1;
  for (const h of HEAVY) {
    const d = f - h;
    if (d >= -2 && d < 0) g = Math.min(g, 0.8);
    else if (d >= 0 && d < 12) g = Math.min(g, 0.7 + 0.3 * (d / 12));
  }
  return g;
};

const Seg: React.FC<{ r: readonly [number, number]; children: React.ReactNode }> = ({ r, children }) => (
  <Sequence from={r[0]} durationInFrames={r[1] - r[0]}>
    {children}
  </Sequence>
);

export const CW5Root: React.FC = () => (
  <div style={{ position: "absolute", inset: 0, background: "#060b16", overflow: "hidden" }}>
    <Audio src={staticFile("commute_wars/bgm_cut.mp3")} volume={(f) => 0.85 * duck(f)} />
    <SfxTrack cues={ALL_CUES} />
    <Seg r={SEG5.p1}>
      <P1Hook />
    </Seg>
    <Seg r={SEG5.p2}>
      <P2Levels />
    </Seg>
    <Seg r={SEG5.p3}>
      <P3Breath />
    </Seg>
    <Seg r={SEG5.p4a}>
      <P4aHuitian />
    </Seg>
    <Seg r={SEG5.p4b}>
      <P4bDinner />
    </Seg>
    <Seg r={SEG5.p5}>
      <P5Airport />
    </Seg>
    <Seg r={SEG5.p6}>
      <P6Toy />
    </Seg>
  </div>
);
