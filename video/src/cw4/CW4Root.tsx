import "@fontsource/noto-sans-sc/900.css";
import React from "react";
import { Audio, Sequence, staticFile } from "remotion";
import { P1Hook, p1Cues } from "./P1Hook";
import { P2Breath, p2Cues } from "./P2Breath";
import { P3Board, p3Cues } from "./P3Board";
import { P4aHuitian, p4aCues } from "./P4aHuitian";
import { P4bDinner, p4bCues } from "./P4bDinner";
import { P5Airport, p5Cues } from "./P5Airport";
import { P6Finale, p6Cues } from "./P6Finale";
import { SfxTrack, type Cue } from "./sfx";

/** 段落边界（全部是强拍） */
export const SEG = {
  p1: [0, 466],
  p2: [466, 1157],
  p3: [1157, 1689],
  p4a: [1689, 2327],
  p4b: [2327, 2997],
  p5: [2997, 4068],
  p6: [4068, 5138],
} as const;

const ALL_CUES: Cue[] = [...p1Cues, ...p2Cues, ...p3Cues, ...p4aCues, ...p4bCues, ...p5Cues, ...p6Cues];

const Seg: React.FC<{ r: readonly [number, number]; children: React.ReactNode }> = ({ r, children }) => (
  <Sequence from={r[0]} durationInFrames={r[1] - r[0]}>
    {/* 场景内部一律使用全局帧号：用 Sequence 外层偏移还原 */}
    {children}
  </Sequence>
);

export const CW4Root: React.FC = () => (
  <div style={{ position: "absolute", inset: 0, background: "#05070D", overflow: "hidden" }}>
    <Audio src={staticFile("commute_wars/bgm_cut.mp3")} volume={0.85} />
    <SfxTrack cues={ALL_CUES} />
    <Seg r={SEG.p1}>
      <P1Hook />
    </Seg>
    <Seg r={SEG.p2}>
      <P2Breath />
    </Seg>
    <Seg r={SEG.p3}>
      <P3Board />
    </Seg>
    <Seg r={SEG.p4a}>
      <P4aHuitian />
    </Seg>
    <Seg r={SEG.p4b}>
      <P4bDinner />
    </Seg>
    <Seg r={SEG.p5}>
      <P5Airport />
    </Seg>
    <Seg r={SEG.p6}>
      <P6Finale />
    </Seg>
  </div>
);
