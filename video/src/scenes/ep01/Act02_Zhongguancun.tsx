import React from "react";
import { useCurrentFrame } from "remotion";
import beijingSubwayJson from "../../data/beijing_subway_zgc.json";
import { BeijingStage, type Callout, type CustomMapPath } from "../../ep01/BeijingStage";
import { MANIFEST, originById } from "../../ep01/data";
import { areaAt } from "../../ep01/fields";
import { clamp, easeInOutCubic, easeOutCubic, lerp } from "../../ep01/geo";
import { FPS, TIMELINE } from "../../ep01/timeline";
import { CinemaClock } from "../../ep01/ui";
import { wordSec } from "../../motion/beats";
import { MetricTicker, WordStaggerPills } from "../../motion/primitives";

type SubwayLineData = { name: string; color: string; pts: [number, number][]; stations: [number, number][] };
const SUBWAYS = beijingSubwayJson as unknown as Record<string, SubwayLineData>;

const ZGC = originById("zgc");
const ACT = TIMELINE.acts.act_02;

const tRel = (clipId: string) => TIMELINE.clipById[clipId].startSec - ACT.startSec;

const T_02_02 = tRel("sec_02_02"); // "中关村，这里聚集着成片的写字楼和高校。"
const T_02_03 = tRel("sec_02_03"); // "从清晨的第一班地铁，到深夜还亮着灯的格子间，它几乎从不真正停下来。"
const T_02_04 = tRel("sec_02_04"); // "我们把起点换到这里，固定一个小时车程，把这一天从头到尾放一遍。"
const T_02_05 = tRel("sec_02_05"); // "同样的路网...就像——城市在呼吸。"
const ACT_DUR = ACT.endSec - ACT.startSec;

/**
 * 非匀速 24h 时间映射（严格单调、C∞ 平滑）：
 * 在早高峰（07:30–09:30）与晚高峰（17:00–19:30）自动放慢 ~2.4 倍，
 * 让城市急剧收缩与重新舒张的呼吸张力拉满！
 */
const WARP_STEPS = 240;
const WARP_LUT: number[] = (() => {
  const cum = [0];
  for (let i = 1; i <= WARP_STEPS; i++) {
    const h = (3 + ((i - 0.5) / WARP_STEPS) * 24) % 24;
    const morningSlow = 1.35 * Math.exp(-Math.pow((h - 8.4) / 1.35, 2));
    const eveningSlow = 1.75 * Math.exp(-Math.pow((h - 17.8) / 1.45, 2));
    cum.push(cum[i - 1] + 1 + morningSlow + eveningSlow);
  }
  const total = cum[WARP_STEPS];
  return cum.map((v) => v / total);
})();

function warped24h(u: number): number {
  const x = clamp(u, 0, 1);
  // 二分查表反求 h ∈ [0, 24]
  let lo = 0;
  let hi = WARP_STEPS;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (WARP_LUT[mid] <= x) lo = mid;
    else hi = mid;
  }
  const span = WARP_LUT[hi] - WARP_LUT[lo] || 1;
  const frac = (x - WARP_LUT[lo]) / span;
  return ((lo + frac) / WARP_STEPS) * 24;
}

const windowAlpha = (t: number, start: number, end: number, fadeIn = 0.5, fadeOut = 0.5) => {
  if (t < start || t > end) return 0;
  return clamp((t - start) / fadeIn, 0, 1) * clamp((end - t) / fadeOut, 0, 1);
};

export const Act02_Zhongguancun: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;

  let hour = 3.0;
  let spreadMin = 0;

  const cycleStart = T_02_04 + 2.2; // 念到“把这一天从头到尾放一遍”时启动第一轮 24h
  if (t < cycleStart) {
    const p = clamp((t - T_02_02) / 3.2, 0, 1);
    spreadMin = 60 * easeInOutCubic(p);
    hour = 3.0;
  } else if (t < T_02_05) {
    // 第一轮完整 24h（~11s 纯音乐+画面观察窗口）：让观众完整看一遍早晚高峰收缩与深夜舒张
    spreadMin = 60;
    const p1 = clamp((t - cycleStart) / Math.max(1, T_02_05 - cycleStart), 0, 1);
    hour = (3 + warped24h(p1)) % 24;
  } else {
    // 第二轮完整 24h（~12.3s）：旁白缓缓进入“同样的路网……就像，城市在……呼吸？”
    spreadMin = 60;
    const p2 = clamp((t - T_02_05) / Math.max(1, ACT_DUR - T_02_05), 0, 1);
    hour = (3 + warped24h(p2)) % 24;
  }

  // 2.5D 高空航拍悬停镜头
  let cameraScale = 1.08;
  let cameraPitch = 14;
  let cameraYaw = 3;
  let cameraPan: [number, number] = [0, 8];

  if (t < T_02_04) {
    const p = easeInOutCubic(clamp(t / T_02_04, 0, 1));
    cameraScale = lerp(1.78, 1.06, p);
    cameraPitch = lerp(26, 13, p);
    cameraYaw = lerp(5, 2, p);
    cameraPan = [lerp(-16, 0, p), lerp(24, -14, p)];
  } else {
    const p = clamp((t - T_02_04) / Math.max(1, ACT_DUR - T_02_04), 0, 1);
    cameraScale = lerp(1.06, 1.12, Math.sin(p * Math.PI));
    cameraPitch = lerp(13, 9, p);
    cameraYaw = lerp(2, -2.5, p);
    cameraPan = [0, -14];
  }

  // 地理内生高光：24h 双潮汐极限线（03:00 最高潮青蓝外边界 + 17:00 最低潮珊瑚红内边界）
  const tidalFade = t >= T_02_04 ? easeOutCubic(clamp((t - T_02_04) / 1.4, 0, 1)) : 0;

  // “清晨第一班地铁” -> 不画实线与站点，用对应线路颜色的长尾跑马灯光带优雅扫过 4/10/13 号线全线！
  const subwayAlpha = windowAlpha(t, T_02_03 - 0.15, T_02_04 + 0.4, 0.35, 0.65);
  const customPaths: CustomMapPath[] =
    subwayAlpha > 0.01
      ? [
          {
            id: "subway-line4-comet",
            coords: SUBWAYS["4"].pts,
            color: "#22d3ee",
            width: 3.0,
            opacity: subwayAlpha * 0.92,
            cometTailRatio: 0.68,
            flowPhase: easeInOutCubic(clamp((t - (T_02_03 - 0.15)) / 3.8, 0, 1)) * 1.68,
          },
          {
            id: "subway-line10-comet",
            coords: SUBWAYS["10"].pts,
            color: "#38bdf8",
            width: 2.8,
            opacity: subwayAlpha * 0.88,
            cometTailRatio: 0.62,
            flowPhase: easeInOutCubic(clamp((t - (T_02_03 + 0.15)) / 4.2, 0, 1)) * 1.62,
          },
          {
            id: "subway-line13-comet",
            coords: SUBWAYS["13"].pts,
            color: "#fbbf24",
            width: 2.8,
            opacity: subwayAlpha * 0.86,
            cometTailRatio: 0.72,
            flowPhase: easeInOutCubic(clamp((t - (T_02_03 + 0.35)) / 3.8, 0, 1)) * 1.72,
          },
        ]
      : [];

  // “深夜还亮着灯的格子间” -> 保持等时圈原亮度，在中关村叠加极轻柔的卫星夜景暖光点缀
  const cubicleAlpha = windowAlpha(t, T_02_03 + 2.1, T_02_04 + 0.5, 0.65, 0.75);

  // 极简地标标注（只保留“中关村”，地铁光带不标几号线）
  const callouts: Callout[] = [
    {
      id: "zgc-origin",
      text: "中关村",
      at: ZGC.wgs,
      dx: -130,
      dy: -64,
      appearAt: T_02_02 + 0.15,
      hideAt: T_02_04 + 0.8,
    },
  ];

  // 底部 24h 时间轴柔和淡入上浮（彻底消除突兀出现！）
  const diurnalAlpha =
    t >= T_02_04 - 0.5
      ? easeOutCubic(clamp((t - (T_02_04 - 0.5)) / 0.95, 0, 1)) * clamp((ACT_DUR - 0.4 - t) / 0.5, 0, 1)
      : 0;

  // 上方极简大字时钟（全程陪伴 24h 呼吸直至本幕柔和淡出）
  const clockAlpha =
    t >= T_02_04
      ? clamp((t - T_02_04) / 0.6, 0, 1) * clamp((ACT_DUR - 0.5 - t) / 0.6, 0, 1)
      : 0;
  const hh = Math.floor(((hour % 24) + 24) % 24);
  const mm = Math.floor((((hour % 1) + 1) % 1) * 60);
  const timeText = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  const isNight = hour < 6.5 || hour >= 21;
  const isRush = (hour >= 7.2 && hour <= 9.5) || (hour >= 16.5 && hour <= 19.2);
  const clockColor = isRush ? "#f86874" : isNight ? "#38bdf8" : "#f59e0b";

  // 逐词微节拍：中关村开场“写字楼 / 高校 / 第一班地铁 / 深夜格子间”精准踩字弹亮
  const zgcPills = [
    { id: "z-office", label: "写字楼", atSec: wordSec("sec_02_02", "写字楼", ACT.startSec, T_02_02 + 1.8), accent: "#38bdf8" },
    { id: "z-uni", label: "高校", atSec: wordSec("sec_02_02", "高校", ACT.startSec, T_02_02 + 2.8), accent: "#7dd3fc" },
    { id: "z-sub", label: "第一班地铁", atSec: wordSec("sec_02_03", "地铁", ACT.startSec, T_02_03 + 1.2), accent: "#22d3ee" },
    { id: "z-light", label: "深夜格子间", atSec: wordSec("sec_02_03", "格子间", ACT.startSec, T_02_03 + 3.2), accent: "#fbbf24" },
  ];

  // 24h 实时状态锚点与可达面积百分比条（让观众观察 24h 呼吸时持续有量化反馈！）
  const zgcLiveArea = areaAt(ZGC, hour, spreadMin);
  const zgcMaxArea = ZGC.areas_24[3][5];
  const zgcRatio = clamp(zgcLiveArea / Math.max(1, zgcMaxArea), 0, 1);
  const stateBadge =
    hour >= 7.2 && hour <= 9.5
      ? "早高峰急缩"
      : hour >= 16.5 && hour <= 19.2
      ? "晚高峰极值"
      : isNight
      ? "深夜舒张"
      : "午间回弹";

  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <BeijingStage
        manifest={MANIFEST}
        origin={ZGC}
        hour={hour}
        spreadMin={spreadMin}
        refHour={tidalFade > 0.01 ? 3 : null}
        refOpacity={0.34 * tidalFade}
        innerTidalHour={tidalFade > 0.01 ? 17 : null}
        innerTidalOpacity={0.42 * tidalFade}
        customPaths={customPaths}
        cubicleGlow={cubicleAlpha > 0.01 ? { at: ZGC.wgs, opacity: cubicleAlpha, timeSec: t } : null}
        cameraScale={cameraScale}
        cameraPan={cameraPan}
        cameraPitch={cameraPitch}
        cameraYaw={cameraYaw}
        timeSec={t}
        launchAtSec={T_02_02}
        callouts={callouts}
        hud="diurnal"
        diurnalOpacity={diurnalAlpha}
      />

      <WordStaggerPills items={zgcPills} t={t} hideAt={T_02_04 + 0.1} x={960} y={84} />

      <CinemaClock timeText={timeText} color={clockColor} top={52} size={56} opacity={clockAlpha} />

      <MetricTicker
        badge={stateBadge}
        valueText={`${Math.round(zgcLiveArea).toLocaleString("en-US")} km²`}
        ratio={zgcRatio}
        ratioLabel={`峰值 ${Math.round(zgcRatio * 100)}%`}
        color={clockColor}
        opacity={clockAlpha}
        x={1554}
        y={42}
      />
    </div>
  );
};
