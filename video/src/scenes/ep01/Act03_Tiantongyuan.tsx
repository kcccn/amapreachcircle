import React from "react";
import { useCurrentFrame } from "remotion";
import litangSplitJson from "../../data/litang_anli_split.json";
import { BeijingStage, type Callout, type CustomMapPath, type PoeticArc } from "../../ep01/BeijingStage";
import { MANIFEST, originById } from "../../ep01/data";
import { clamp, easeInOutCubic, easeOutCubic, lerp } from "../../ep01/geo";
import { FPS, TIMELINE } from "../../ep01/timeline";
import { CinemaClock, FocalStat } from "../../ep01/ui";
import { wordSec } from "../../motion/beats";
import { CompareBarCard, StepMemoryRail } from "../../motion/primitives";

const LITANG = litangSplitJson as unknown as { north: [number, number][]; south: [number, number][] };

const TTY = originById("tty");
const XIDAN = originById("xidan");
const ACT = TIMELINE.acts.act_03;

const tRel = (clipId: string) => TIMELINE.clipById[clipId].startSec - ACT.startSec;

const T_03A_02 = tRel("sec_03a_02"); // "有些地方明明更远，却反而能更早抵达。"
const T_03A_03 = tRel("sec_03a_03"); // "早上八点的天通苑，人们陆续出门，赶着去上班。"
const T_03A_04 = tRel("sec_03a_04"); // "开车二十分钟，沿着立汤路、安立路一线，往北已经窜到了十一公里外的小汤山，而往南则停留在六公里外的奥森南园..."
const T_03B_01 = tRel("sec_03b_01"); // "开车三十五分钟，等时圈在北部完全伸展开来，往西北能到沙河，往东能到首都机场，而南侧则堪堪触及四环。"
const T_03B_02 = tRel("sec_03b_02"); // "开车六十分钟，它已经沿着五环把北京城绕了大半圈，可在中心城区，依旧举步维艰。"
const T_03B_03 = tRel("sec_03b_03"); // "对于住在天通苑的人而言，这或许是再熟悉不过的日常。"
const T_03B_04 = tRel("sec_03b_04"); // "地图上看起来近在咫尺的地方，却要花上大半个早晨才能抵达。"

const COORD_XIAOTANGSHAN: [number, number] = [116.395, 40.178];
const COORD_AOSEN: [number, number] = [116.392, 40.014];
const COORD_SHAHE: [number, number] = [116.288, 40.148];
const COORD_AIRPORT: [number, number] = [116.603, 40.079];
const COORD_RING4_N: [number, number] = [116.391, 39.987];

const windowAlpha = (t: number, start: number, end: number, fadeIn = 0.45, fadeOut = 0.4) => {
  if (t < start || t > end) return 0;
  return clamp((t - start) / fadeIn, 0, 1) * clamp((end - t) / fadeOut, 0, 1);
};

export const Act03_Tiantongyuan: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;

  // 1. 三段阶梯蔓延：0 -> 20 min (驻留) -> 35 min (驻留) -> 60 min (驻留)
  let spreadMin = 0;
  if (t >= T_03A_04 && t < T_03B_01) {
    spreadMin = 20 * easeOutCubic(clamp((t - T_03A_04) / 4.2, 0, 1));
  } else if (t >= T_03B_01 && t < T_03B_02) {
    spreadMin = lerp(20, 35, easeOutCubic(clamp((t - T_03B_01) / 3.8, 0, 1)));
  } else if (t >= T_03B_02) {
    spreadMin = lerp(35, 60, easeOutCubic(clamp((t - T_03B_02) / 4.6, 0, 1)));
  }

  // 2. 二战纪录片 36° 战线沙盘斜视运镜（结尾主动推近天通苑->市中心拥堵断层，消除静止发空感）
  let cameraScale = 2.45;
  let cameraPitch = 36;
  let cameraYaw = 6;
  let cameraPan: [number, number] = [0, 26];

  if (t < T_03A_03) {
    // 开场“距离似乎也变得不那么可靠了”：大倾角 36° 斜视俯瞰北京多地标，随后缓缓推近聚焦天通苑
    const p = easeInOutCubic(clamp(t / Math.max(1, T_03A_03), 0, 1));
    cameraScale = lerp(1.42, 2.48, p);
    cameraPitch = lerp(35, 37, p);
    cameraYaw = lerp(-3, 6.2, p);
    cameraPan = [lerp(-18, 12, p), lerp(-22, 34, p)];
  } else if (t < T_03B_01) {
    const p = easeInOutCubic(clamp((t - T_03A_03) / Math.max(1, T_03B_01 - T_03A_03), 0, 1));
    cameraScale = lerp(2.48, 2.25, p);
    cameraPitch = lerp(37, 34, p);
    cameraYaw = lerp(6.2, 5.5, p);
    cameraPan = [lerp(12, 0, p), lerp(34, 18, p)];
  } else if (t < T_03B_02) {
    const p = easeInOutCubic(clamp((t - T_03B_01) / 4.2, 0, 1));
    cameraScale = lerp(2.25, 1.58, p);
    cameraPitch = lerp(34, 24, p);
    cameraYaw = lerp(5.5, 2.5, p);
    cameraPan = [lerp(0, -18, p), lerp(18, 6, p)];
  } else if (t < T_03B_03) {
    const p = easeInOutCubic(clamp((t - T_03B_02) / 4.5, 0, 1));
    cameraScale = lerp(1.58, 1.15, p);
    cameraPitch = lerp(24, 14, p);
    cameraYaw = lerp(2.5, 0, p);
    cameraPan = [lerp(-18, 0, p), lerp(6, -18, p)];
  } else {
    // 结尾“对于天通苑的人而言…近在咫尺”：缓慢向南推近，聚焦天通苑与市中心之间咫尺却难达的断层！
    const p = easeInOutCubic(clamp((t - T_03B_03) / 9.5, 0, 1));
    cameraScale = lerp(1.15, 1.48, p);
    cameraPitch = lerp(14, 23, p);
    cameraYaw = lerp(0, -2.5, p);
    cameraPan = [0, lerp(-18, 28, p)];
  }

  // 3. 立汤路-安立路双跑马灯光带（从“早上八点的天通苑”起即缓慢向南北延伸，20 分钟完全展开时刚好抵达终点）
  const litangCometAlpha = windowAlpha(t, T_03A_03 + 0.2, T_03B_01 + 0.3, 0.55, 0.85);
  const litangSpan = Math.max(1, T_03A_04 + 4.2 - (T_03A_03 + 0.2));
  const litangProg = easeInOutCubic(clamp((t - (T_03A_03 + 0.2)) / litangSpan, 0, 1));
  const customPaths: CustomMapPath[] =
    litangCometAlpha > 0.01
      ? [
          {
            id: "litang-north-comet",
            coords: LITANG.north,
            color: "#7dd3fc",
            width: 3.4,
            opacity: litangCometAlpha * 0.92,
            cometTailRatio: 0.82,
            flowPhase: litangProg,
          },
          {
            id: "anli-south-comet",
            coords: LITANG.south,
            color: "#fde68a",
            width: 3.4,
            opacity: litangCometAlpha * 0.9,
            cometTailRatio: 0.82,
            flowPhase: litangProg,
          },
        ]
      : [];

  // 北四环、五环钳形亮边 + 中心二三四环完整骨架对照（四环亮起后保持常亮不消失！）
  const ring4Alpha =
    t >= T_03B_01 + 6.6
      ? lerp(0.85, 0.58, easeInOutCubic(clamp((t - (T_03B_02 + 1.6)) / 1.2, 0, 1))) *
        easeOutCubic(clamp((t - (T_03B_01 + 6.6)) / 0.7, 0, 1))
      : 0;
  const ring5Alpha = t >= T_03B_02 + 1.6 ? 0.88 * easeOutCubic(clamp((t - (T_03B_02 + 1.6)) / 0.9, 0, 1)) : 0;
  const ring2Alpha = t >= T_03B_02 + 4.2 ? 0.55 * easeOutCubic(clamp((t - (T_03B_02 + 4.2)) / 0.8, 0, 1)) : 0;
  const ring3Alpha = t >= T_03B_02 + 4.2 ? 0.48 * easeOutCubic(clamp((t - (T_03B_02 + 4.2)) / 0.8, 0, 1)) : 0;

  // 末尾“对于天通苑的人而言……近在咫尺”：去掉直线与“市中心”，改为 4 条从天通苑缓缓飞向市内核心地标的半圆航线弧！
  const arcBase = T_03B_03 + 0.5;
  const makeArc = (delay: number, dur: number) => ({
    progress: easeInOutCubic(clamp((t - (arcBase + delay)) / dur, 0, 1)),
    opacity: clamp((t - (arcBase + delay)) / 0.55, 0, 1),
  });
  const arcZgc = makeArc(0.0, 2.8);
  const arcWangjing = makeArc(0.9, 3.0);
  const arcXidan = makeArc(1.8, 3.4);
  const arcGuomao = makeArc(2.6, 3.6);

  const COORD_ZGC: [number, number] = [116.3105, 39.9834];
  const COORD_WANGJING: [number, number] = [116.47, 39.9985];
  const COORD_GUOMAO: [number, number] = [116.456, 39.9085];

  const poeticArcs: PoeticArc[] = [
    { id: "tty-to-zgc", from: TTY.wgs, to: COORD_ZGC, progress: arcZgc.progress, opacity: arcZgc.opacity * 0.88, archPx: 76 },
    { id: "tty-to-wangjing", from: TTY.wgs, to: COORD_WANGJING, progress: arcWangjing.progress, opacity: arcWangjing.opacity * 0.86, archPx: 72 },
    { id: "tty-to-xidan", from: TTY.wgs, to: XIDAN.wgs, progress: arcXidan.progress, opacity: arcXidan.opacity * 0.88, archPx: 110 },
    { id: "tty-to-guomao", from: TTY.wgs, to: COORD_GUOMAO, progress: arcGuomao.progress, opacity: arcGuomao.opacity * 0.88, archPx: 102 },
  ];

  // 5. 极简地标标注：开场多地标同屏建立空间感，念到“天通苑”时隐去其余、独留主角！
  const callouts: Callout[] = [
    // 开场多地标群像（0.5s 陆续浮现，T_03A_03 念到“早上八点的天通苑”时同步隐去）
    {
      id: "intro-xts",
      text: "小汤山",
      at: COORD_XIAOTANGSHAN,
      dx: 84,
      dy: -36,
      appearAt: 0.6,
      hideAt: T_03A_03 + 0.1,
    },
    {
      id: "intro-aosen",
      text: "奥森南园",
      at: COORD_AOSEN,
      dx: 92,
      dy: 22,
      appearAt: 1.0,
      hideAt: T_03A_03 + 0.1,
    },
    {
      id: "intro-zgc",
      text: "中关村",
      at: [116.3105, 39.9834],
      dx: -98,
      dy: -24,
      appearAt: 1.35,
      hideAt: T_03A_03 + 0.1,
    },
    {
      id: "intro-wangjing",
      text: "望京",
      at: [116.47, 39.9985],
      dx: 84,
      dy: -16,
      appearAt: 1.7,
      hideAt: T_03A_03 + 0.1,
    },
    {
      id: "intro-guomao",
      text: "国贸",
      at: [116.456, 39.9085],
      dx: 82,
      dy: 28,
      appearAt: 2.05,
      hideAt: T_03A_03 + 0.1,
    },
    {
      id: "intro-xidan",
      text: "西单",
      at: XIDAN.wgs,
      dx: -92,
      dy: 32,
      appearAt: 2.4,
      hideAt: T_03A_03 + 0.1,
    },
    // 主角天通苑：从开场即在场，其余地标隐去后独留焦点
    {
      id: "tty-origin",
      text: "天通苑",
      at: TTY.wgs,
      dx: -130,
      dy: -26,
      appearAt: 0.4,
      hideAt: T_03B_04 + 4.5,
    },
    {
      id: "xiaotangshan",
      text: "小汤山",
      sub: "11 km",
      at: COORD_XIAOTANGSHAN,
      dx: 105,
      dy: -44,
      appearAt: T_03A_04 + 4.2,
      hideAt: T_03B_01 + 0.3,
    },
    {
      id: "aosen",
      text: "奥森南园",
      sub: "6 km",
      at: COORD_AOSEN,
      dx: 110,
      dy: 30,
      appearAt: T_03A_04 + 7.2,
      hideAt: T_03B_01 + 0.3,
    },
    {
      id: "shahe",
      text: "沙河",
      at: COORD_SHAHE,
      dx: -115,
      dy: -42,
      appearAt: T_03B_01 + 3.6,
      hideAt: T_03B_02 + 0.4,
    },
    {
      id: "airport",
      text: "首都机场",
      at: COORD_AIRPORT,
      dx: 88,
      dy: -24,
      appearAt: T_03B_01 + 5.2,
      hideAt: T_03B_02 + 0.4,
    },
    {
      id: "ring4-south",
      text: "四环",
      at: COORD_RING4_N,
      dx: -125,
      dy: 42,
      appearAt: T_03B_01 + 7.2,
      hideAt: T_03B_02 + 0.4,
    },
    {
      id: "ring5-wrap",
      text: "五环",
      at: [116.535, 39.96],
      dx: 96,
      dy: -28,
      appearAt: T_03B_02 + 2.4,
      hideAt: T_03B_03 + 0.6,
    },
    {
      id: "end-zgc",
      text: "中关村",
      at: COORD_ZGC,
      dx: -96,
      dy: -24,
      appearAt: arcBase + 0.6,
      hideAt: T_03B_04 + 6.0,
    },
    {
      id: "end-wangjing",
      text: "望京",
      at: COORD_WANGJING,
      dx: 86,
      dy: -24,
      appearAt: arcBase + 1.5,
      hideAt: T_03B_04 + 6.0,
    },
    {
      id: "end-xidan",
      text: "西单",
      at: XIDAN.wgs,
      dx: 68,
      dy: 46,
      appearAt: arcBase + 2.4,
      hideAt: T_03B_04 + 6.0,
    },
    {
      id: "end-guomao",
      text: "国贸",
      at: COORD_GUOMAO,
      dx: 92,
      dy: 20,
      appearAt: arcBase + 3.2,
      hideAt: T_03B_04 + 6.0,
    },
  ];

  // 6. 随讲随现的极简时间焦点 + 亚里同款“三阶空间记忆轨（20/35/60 min）” + 南北不对称动态对比柱条！
  const clock08Alpha = windowAlpha(t, T_03A_03, T_03A_04 - 0.1, 0.5, 0.4);
  const stepAlpha = windowAlpha(t, T_03A_04 + 0.1, T_03B_03 - 0.3, 0.45, 0.5);
  const activeStepIdx = t < T_03B_01 ? 0 : t < T_03B_02 ? 1 : 2;
  const wNorth11 = wordSec("sec_03a_04", "十一", ACT.startSec, T_03A_04 + 3.8);
  const wSouth6 = wordSec("sec_03a_04", "六公里", ACT.startSec, T_03A_04 + 6.8);

  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <BeijingStage
        manifest={MANIFEST}
        origin={TTY}
        hour={8}
        spreadMin={spreadMin}
        cameraScale={cameraScale}
        cameraPan={cameraPan}
        cameraPitch={cameraPitch}
        cameraYaw={cameraYaw}
        timeSec={t}
        launchAtSec={T_03A_04}
        customPaths={customPaths}
        ringHighlights={{
          ring2: ring2Alpha,
          ring3: ring3Alpha,
          ring4: ring4Alpha,
          ring5: ring5Alpha,
        }}
        poeticArcs={poeticArcs}
        callouts={callouts}
        hud="none"
      />

      <CinemaClock timeText="08:00" color="#f59e0b" top={90} size={70} opacity={clock08Alpha} />

      <FocalStat
        value={String(Math.round(spreadMin))}
        unit="min"
        x={1520}
        y={104}
        color="#f86874"
        progress={stepAlpha}
      />

      <StepMemoryRail
        items={[
          { id: "s20", title: "20 min", sub: "北 11km · 南 6km", accent: "#38bdf8" },
          { id: "s35", title: "35 min", sub: "沙河 → 首都机场", accent: "#f59e0b" },
          { id: "s60", title: "60 min", sub: "绕五环 · 难进城", accent: "#f86874" },
        ]}
        activeIdx={activeStepIdx}
        opacity={stepAlpha}
        x={1520}
        y={224}
      />

      <CompareBarCard
        kicker="20 分钟 · 南北不对称距离"
        rows={[
          { label: "往北 · 小汤山", valueText: "11 km", ratio: 1.0, color: "#38bdf8", atSec: wNorth11 },
          { label: "往南 · 奥森南园", valueText: "6 km", ratio: 6 / 11, color: "#f86874", atSec: wSouth6 },
        ]}
        t={t}
        appearAt={wNorth11}
        hideAt={T_03B_01 - 0.2}
        x={60}
        y={310}
        width={330}
      />
    </div>
  );
};
