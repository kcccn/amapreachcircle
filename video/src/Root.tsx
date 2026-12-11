import React from "react";
import { Composition } from "remotion";
import "@fontsource/noto-sans-sc/400.css";
import "@fontsource/noto-sans-sc/700.css";
import "@fontsource/noto-sans-sc/800.css";
import "@fontsource/inter/400.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/inter/800.css";
import ranking from "./data/ranking.json";
import type { Ranking } from "./types";
import { SECTIONS } from "./v2/timing";
import { C1_PLAINS, C2_RIVERS, C3_VALLEYS } from "./v2/tourConfig";
import { V2A_Hook } from "./scenes/V2A_Hook";
import { V2B_Caliber } from "./scenes/V2B_Caliber";
import { V2C_Tour } from "./scenes/V2C_Tour";
import { V2D_TopTen } from "./scenes/V2D_TopTen";
import { V2E_Coda } from "./scenes/V2E_Coda";
import { V2F_Method } from "./scenes/V2F_Method";
import { Sample_Spread, Sample_Spread_Gold } from "./scenes/Sample_Spread";
import { EP01_TOTAL_FRAMES, TIMELINE as EP01_TIMELINE } from "./ep01/timeline";
import { EP01_Beijing, EP01_Act01Preview } from "./scenes/ep01/EP01Root";
import { Act01_Xidan } from "./scenes/ep01/Act01_Xidan";
import { Act02_Zhongguancun } from "./scenes/ep01/Act02_Zhongguancun";
import { Act03_Tiantongyuan } from "./scenes/ep01/Act03_Tiantongyuan";
import { Act04_EveningNight } from "./scenes/ep01/Act04_EveningNight";
import { Act05_Outro } from "./scenes/ep01/Act05_Outro";
import { ACT05_V2_FRAMES, Act05_Outro_V2 } from "./scenes/ep01/Act05_Outro_V2";
import { EP01Cover } from "./scenes/ep01/EP01Cover";
import { CW_FPS, CW_TOTAL_FRAMES } from "./commute_wars/beats";
import { CommuteWarsRoot } from "./commute_wars/CommuteWarsRoot";
import { CW4Root } from "./cw4/CW4Root";
import { CW5Root } from "./cw5/CW5Root";

const data = ranking as unknown as Ranking;

const V2 = [
  { id: "V2-A-Hook", component: V2A_Hook, section: "V2_A" },
  { id: "V2-B-Caliber", component: V2B_Caliber, section: "V2_B" },
  { id: "V2-C1-Plains", component: V2C_Tour, section: "V2_C1", config: C1_PLAINS },
  { id: "V2-C2-Rivers", component: V2C_Tour, section: "V2_C2", config: C2_RIVERS },
  { id: "V2-C3-Valleys", component: V2C_Tour, section: "V2_C3", config: C3_VALLEYS },
  { id: "V2-D-TopTen", component: V2D_TopTen, section: "V2_D" },
  { id: "V2-E-Coda", component: V2E_Coda, section: "V2_E" },
  { id: "V2-F-Method", component: V2F_Method, section: "V2_F" },
] as const;

export const RemotionRoot: React.FC = () => {
  return (
    <>
      {V2.map((c) => (
        <Composition
          key={c.id}
          id={c.id}
          component={c.component as React.ComponentType<any>}
          durationInFrames={SECTIONS[c.section].frames}
          fps={30}
          width={1920}
          height={1080}
          defaultProps={{ data, ...(("config" in c && c.config) ? { config: c.config } : {}) }}
        />
      ))}
      <Composition
        id="Sample-Spread"
        component={Sample_Spread}
        durationInFrames={290}
        fps={30}
        width={1920}
        height={1080}
      />
      <Composition
        id="Sample-Spread-Gold"
        component={Sample_Spread_Gold}
        durationInFrames={220}
        fps={30}
        width={1920}
        height={1080}
      />

      {/* EP01《为什么晚高峰的北京，缩小了 30 多倍？》 */}
      <Composition
        id="EP01-Beijing"
        component={EP01_Beijing}
        durationInFrames={EP01_TOTAL_FRAMES}
        fps={30}
        width={1920}
        height={1080}
      />
      <Composition
        id="EP01-Act01-Preview"
        component={EP01_Act01Preview}
        durationInFrames={EP01_TIMELINE.acts.act_01.durationFrames}
        fps={30}
        width={1920}
        height={1080}
      />
      <Composition
        id="EP01-Act01"
        component={Act01_Xidan}
        durationInFrames={EP01_TIMELINE.acts.act_01.durationFrames}
        fps={30}
        width={1920}
        height={1080}
      />
      <Composition
        id="EP01-Act02"
        component={Act02_Zhongguancun}
        durationInFrames={EP01_TIMELINE.acts.act_02.durationFrames}
        fps={30}
        width={1920}
        height={1080}
      />
      <Composition
        id="EP01-Act03"
        component={Act03_Tiantongyuan}
        durationInFrames={EP01_TIMELINE.acts.act_03.durationFrames}
        fps={30}
        width={1920}
        height={1080}
      />
      <Composition
        id="EP01-Act04"
        component={Act04_EveningNight}
        durationInFrames={EP01_TIMELINE.acts.act_04.durationFrames}
        fps={30}
        width={1920}
        height={1080}
      />
      <Composition
        id="EP01-Act05"
        component={Act05_Outro}
        durationInFrames={EP01_TIMELINE.acts.act_05.durationFrames}
        fps={30}
        width={1920}
        height={1080}
      />
      <Composition
        id="EP01-Act05-V2"
        component={Act05_Outro_V2}
        durationInFrames={ACT05_V2_FRAMES}
        fps={30}
        width={1920}
        height={1080}
      />
      <Composition
        id="EP01-Cover"
        component={EP01Cover}
        durationInFrames={1}
        fps={30}
        width={1920}
        height={1080}
      />

      {/* 《北京通勤大作战》2分51秒高燃战线推进版 */}
      <Composition
        id="CommuteWars-Beijing"
        component={CommuteWarsRoot}
        durationInFrames={CW_TOTAL_FRAMES}
        fps={CW_FPS}
        width={1920}
        height={1080}
      />
      {/* 《北京通勤大作战》v4 重制版 */}
      <Composition
        id="CommuteWars-Beijing-v4"
        component={CW4Root}
        durationInFrames={CW_TOTAL_FRAMES}
        fps={CW_FPS}
        width={1920}
        height={1080}
      />
      <Composition
        id="CommuteWars-Beijing-v5"
        component={CW5Root}
        durationInFrames={CW_TOTAL_FRAMES}
        fps={CW_FPS}
        width={1920}
        height={1080}
      />
    </>
  );
};
