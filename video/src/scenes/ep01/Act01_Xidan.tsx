import React from "react";
import { useCurrentFrame } from "remotion";
import { BeijingStage, type Callout } from "../../ep01/BeijingStage";
import { MANIFEST, originById } from "../../ep01/data";
import { areaAt } from "../../ep01/fields";
import { clamp, easeInOutCubic, easeOutCubic, lerp } from "../../ep01/geo";
import { FPS, TIMELINE } from "../../ep01/timeline";
import { CinemaClock, FocalStat, RatioMatrix38, TimeShiftBanner, TitleOverlay } from "../../ep01/ui";
import { wordSec } from "../../motion/beats";
import { CompareBarCard, IsochroneDiagramModal, WordStaggerPills } from "../../motion/primitives";

const XIDAN = originById("xidan");
const ACT = TIMELINE.acts.act_01;

const tRel = (clipId: string) => TIMELINE.clipById[clipId].startSec - ACT.startSec;
const tEnd = (clipId: string) => TIMELINE.clipById[clipId].endSec - ACT.startSec;

const T_01A_02 = tRel("sec_01a_02"); // 8.63s: "从西单出发...大约是八千九百平方公里，轻松越过了北京的市界。"
const T_01A_03 = tRel("sec_01a_03"); // 19.29s: "这张图叫作等时圈..."
const T_01B_01 = tRel("sec_01b_01"); // 26.16s: "现在，时间换到下午五点，我们依然从这里出发，依然只开一小时。"
const T_01B_02 = tRel("sec_01b_02"); // 33.00s: "而能到达的面积缩到了二百三十七平方公里(33.0-36.2)，大约是凌晨的三十八分之一(36.3-38.5)，连五环都摸不到(38.6-40.5)。"
const T_01B_03 = tRel("sec_01b_03"); // 41.74s: "北京地图上的空间边界是稳定的，但用时间画出来的这条边界，每个小时都在变。"
const T_01B_04 = tRel("sec_01b_04"); // 49.86s: "所以，或许我们可以说，晚高峰的北京缩小了三十倍。"
const T_01B_04_END = tEnd("sec_01b_04");

const windowAlpha = (t: number, start: number, end: number, fadeIn = 0.45, fadeOut = 0.4) => {
  if (t < start || t > end) return 0;
  return clamp((t - start) / fadeIn, 0, 1) * clamp((end - t) / fadeOut, 0, 1);
};

export const Act01_Xidan: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;

  // 严格按人声逐字卡点（绝不抢跑、绝不错拍！）
  const shiftStart = T_01B_01 - 0.4; // 25.76s: 03:00 开始柔和退成清晰外边界线
  const fadeOutEnd = T_01B_01 + 1.0; // 27.16s: 03:00 退场完毕，保留清晰青蓝发光外边界
  const redLaunch = T_01B_01 + 2.8; // 28.96s: 正好念到“我们依然从这里出发”，红圈从原点出发！
  const redArrive = T_01B_02 + 2.8; // 35.80s: 正好念完“缩到了二百三十七平方公里”，红圈停稳 60 min！
  const ratioStart = T_01B_02 + 3.0; // 36.00s: “大约是凌晨的三十八分之一”全景对比 + 38 格矩阵
  const ring5ZoomAt = T_01B_02 + 5.5; // 38.50s: 正好念到“连五环都摸不到”，镜头推近五环特写！
  const morphStart = T_01B_03 + 2.0; // 43.74s: “每个小时都在变”缓慢水波流动
  const morphPeak = T_01B_03 + 5.6;
  const morphEnd = T_01B_04 - 0.45;

  // 1. 丝滑时间演化
  let hour = 3;
  if (t < fadeOutEnd) {
    hour = 3;
  } else if (t < morphStart) {
    hour = 17;
  } else if (t < morphPeak) {
    hour = lerp(17, 20.5, easeInOutCubic(clamp((t - morphStart) / (morphPeak - morphStart), 0, 1)));
  } else if (t < morphEnd) {
    hour = lerp(20.5, 17, easeInOutCubic(clamp((t - morphPeak) / (morphEnd - morphPeak), 0, 1)));
  } else {
    hour = 17;
  }

  // 2. 主等时圈蔓延（严丝合缝踩在人声字眼上！）
  let spreadMin = 0;
  let mainOpacity = 1;
  if (t < shiftStart) {
    const p = clamp((t - (T_01A_02 + 0.3)) / 7.2, 0, 1);
    spreadMin = 60 * Math.pow(easeInOutCubic(p), 0.92);
    mainOpacity = 1;
  } else if (t < fadeOutEnd) {
    spreadMin = 60;
    mainOpacity = 1 - easeInOutCubic(clamp((t - shiftStart) / (fadeOutEnd - shiftStart), 0, 1));
  } else if (t < redLaunch) {
    spreadMin = 0;
    mainOpacity = 0;
  } else {
    // 28.96s ("依然从这里出发") -> 35.80s ("缩到了二百三十七平方公里") 精准 6.84s 匀速减速停稳！
    const p = clamp((t - redLaunch) / (redArrive - redLaunch), 0, 1);
    spreadMin = 60 * easeOutCubic(p);
    mainOpacity = easeOutCubic(clamp((t - redLaunch) / 0.35, 0, 1));
  }

  // 3. 清晰锐利的 03:00 青蓝外边界（特写期柔和在视野外围等待，拉远揭示 1/38 时瞬间全亮震撼对比！）
  const refHour = t >= shiftStart ? 3 : null;
  let refOpacity = 0;
  if (t >= shiftStart) {
    const fadeIn = easeOutCubic(clamp((t - shiftStart) / 0.9, 0, 1));
    if (t < ratioStart) {
      // 推近西单特写期保持轻柔 0.26，不抢红圈焦点
      refOpacity = 0.26 * fadeIn;
    } else if (t < T_01B_03) {
      // 镜头大拉远揭示 1/38 时，03:00 宏大青蓝边界飙升至 0.65，视觉反差拉满！
      const p = easeInOutCubic(clamp((t - ratioStart) / 1.4, 0, 1));
      refOpacity = lerp(0.26, 0.65, p);
    } else {
      const p = easeInOutCubic(clamp((t - T_01B_03) / 1.5, 0, 1));
      refOpacity = lerp(0.65, 0.24, p);
    }
  }

  // 4. 2.5D 电影级“推近→缓升→大拉远揭示 1/38”运镜（与 03:00 形成镜像呼应，戏剧张力翻倍！）
  let cameraScale = 1.0;
  let cameraPitch = 34;
  let cameraYaw = -8;
  let cameraPan: [number, number] = [0, 36];

  if (t < T_01A_02) {
    const p = clamp(t / T_01A_02, 0, 1);
    cameraScale = lerp(2.05, 2.24, easeInOutCubic(p));
    cameraPitch = lerp(35, 32, p);
    cameraYaw = lerp(-8.5, -6.5, p);
    cameraPan = [lerp(18, 0, p), lerp(48, 32, p)];
  } else if (t < shiftStart) {
    const p = easeInOutCubic(clamp((t - T_01A_02) / 8.5, 0, 1));
    cameraScale = lerp(2.24, 0.96, p);
    cameraPitch = lerp(32, 8, p);
    cameraYaw = lerp(-6.5, 0, p);
    cameraPan = [0, lerp(32, 0, p)];
  } else if (t < redLaunch) {
    // 切换 03:00 -> 17:00 时，镜头顺滑推近回到西单近景（镜像呼应开场，准备发射红圈！）
    const p = easeInOutCubic(clamp((t - shiftStart) / Math.max(0.5, redLaunch - shiftStart), 0, 1));
    cameraScale = lerp(0.96, 2.38, p);
    cameraPitch = lerp(8, 28, p);
    cameraYaw = lerp(0, -5.5, p);
    cameraPan = [lerp(0, -18, p), lerp(0, 26, p)];
  } else if (t < ratioStart) {
    // 红圈艰难扩张（28.96s -> 36.0s）：镜头随红圈挣扎缓缓抬升，近距离感受被困五环内的压迫感
    const p = easeInOutCubic(clamp((t - redLaunch) / Math.max(0.5, ratioStart - redLaunch), 0, 1));
    cameraScale = lerp(2.38, 1.88, p);
    cameraPitch = lerp(28, 22, p);
    cameraYaw = lerp(-5.5, -3.5, p);
    cameraPan = [lerp(-18, -32, p), lerp(26, 16, p)];
  } else if (t < T_01B_03 - 0.1) {
    // 念到“大约是凌晨的三十八分之一，连五环都摸不到”：震撼大拉远至全景，露出 03:00 庞大青蓝外框 + 38 格矩阵！
    const p = easeInOutCubic(clamp((t - ratioStart) / 2.4, 0, 1));
    cameraScale = lerp(1.88, 0.96, p);
    cameraPitch = lerp(22, 8, p);
    cameraYaw = lerp(-3.5, 0, p);
    cameraPan = [lerp(-32, -68, p), lerp(16, 0, p)];
  } else if (t < T_01B_04 - 0.3) {
    // 念到“北京地图上的空间边界是稳定的”：顺滑回中微推，展现二环→六环年轮 + 丝滑水波呼吸
    const p = easeInOutCubic(clamp((t - (T_01B_03 - 0.1)) / 2.6, 0, 1));
    cameraScale = lerp(0.96, 1.12, p);
    cameraPitch = lerp(8, 14, p);
    cameraYaw = lerp(0, -1.5, p);
    cameraPan = [lerp(-68, 0, p), lerp(0, 10, p)];
  } else {
    const p = easeOutCubic(clamp((t - (T_01B_04 - 0.3)) / 3.4, 0, 1));
    cameraScale = lerp(1.12, 1.38, p);
    cameraPitch = lerp(14, 17, p);
    cameraYaw = lerp(-1.5, -1.5, p);
    cameraPan = [0, lerp(10, 44, p)];
  }

  // 5. 地图图案自身高光密度（不堆要素，直接在地图图案里做高光与反差！）
  // 开场 0..9.8s：环路与主干道青蓝流光动画，抓住开场注意力
  const introFlowAlpha = windowAlpha(t, 0.15, T_01A_02 + 1.4, 0.9, 1.3);

  const boundaryAlpha =
    t >= T_01A_02 + 5.8 && t < shiftStart
      ? 0.92 * easeOutCubic(clamp((t - (T_01A_02 + 5.8)) / 0.8, 0, 1))
      : t >= T_01B_03
      ? 0.82 * easeOutCubic(clamp((t - T_01B_03) / 0.8, 0, 1))
      : 0.22;

  // 念到“轻松越过了北京的市界”：市界外穿出的高速触角冰白青蓝高光提亮！
  const outsideGlow = windowAlpha(t, T_01A_02 + 6.3, shiftStart, 0.75, 0.5);

  // 五环与内侧警戒空隙：在念到“连五环都摸不到”时精准点亮！
  const ringRipple = (offsetSec: number, peak: number) =>
    t >= T_01B_03 + offsetSec ? peak * easeOutCubic(clamp((t - (T_01B_03 + offsetSec)) / 0.65, 0, 1)) : 0;

  const ring2Alpha = ringRipple(0.0, 0.72);
  const ring3Alpha = ringRipple(0.28, 0.74);
  const ring4Alpha = ringRipple(0.56, 0.76);
  const ring5Alpha = Math.max(
    t >= ring5ZoomAt - 0.15 ? 0.95 * easeOutCubic(clamp((t - (ring5ZoomAt - 0.15)) / 0.55, 0, 1)) : 0,
    ringRipple(0.84, 0.86)
  );
  const ring6Alpha = ringRipple(1.12, 0.74);
  const ring5TrapGlow = windowAlpha(t, ring5ZoomAt, T_01B_03 + 0.4, 0.5, 0.6);

  // 6. 极简地标标注（严格单焦点，零冗余解释）
  const callouts: Callout[] = [
    {
      id: "xidan-origin",
      text: "西单",
      at: XIDAN.wgs,
      dx: -120,
      dy: -62,
      appearAt: T_01A_02 - 0.3,
      hideAt: T_01A_02 + 4.4,
    },
    {
      id: "bj-border-se",
      text: "市界",
      at: [116.78, 39.58],
      dx: 84,
      dy: 26,
      appearAt: T_01A_02 + 6.4,
      hideAt: shiftStart - 0.3,
    },
    {
      id: "ring5-callout",
      text: "五环",
      at: [116.535, 39.965],
      dx: 86,
      dy: -54,
      appearAt: ring5ZoomAt,
      hideAt: T_01B_03 + 0.2,
    },
    {
      id: "ring6-tag",
      text: "六环",
      at: [116.69, 40.02],
      dx: 68,
      dy: -24,
      appearAt: T_01B_03 + 1.25,
      hideAt: T_01B_04 - 0.5,
    },
  ];

  // 7. 严丝合缝的极简单焦点排印
  const introClockAlpha = windowAlpha(t, 0.4, T_01A_02 - 0.4, 0.7, 0.6);

  const area0300Alpha = windowAlpha(t, T_01A_02 + 4.5, T_01A_03 - 0.3, 0.55, 0.5);
  const liveArea0300 = Math.round(areaAt(XIDAN, 3, spreadMin));

  const diagramStart = T_01A_03 + 0.05;
  const diagramEnd = shiftStart - 0.15;

  // 逐字微节拍：开场 0–8s 三项状态胶囊精准踩在“凌晨三点 / 万籁俱寂 / 几乎没有车”
  const introPills = [
    { id: "p-0300", label: "凌晨三点", sub: "03:00", atSec: wordSec("sec_01a_01", "凌晨", ACT.startSec, 0.4), accent: "#38bdf8" },
    { id: "p-quiet", label: "万籁俱寂", sub: "自由流", atSec: wordSec("sec_01a_01", "万籁", ACT.startSec, 2.2), accent: "#7dd3fc" },
    { id: "p-nocar", label: "几乎无车", sub: "延时 1.02×", atSec: wordSec("sec_01a_01", "几乎", ACT.startSec, 5.4), accent: "#fde68a" },
  ];

  // 面积对比柱条（8,928 vs 237 km²）：念到“二百三十七”与“三十八分之一”瞬间精准弹出对比！
  const w237 = wordSec("sec_01b_02", "二百", ACT.startSec, T_01B_02 + 1.4);
  const wRatio = wordSec("sec_01b_02", "三十八", ACT.startSec, ratioStart);

  const bannerOpacity = windowAlpha(t, shiftStart + 0.1, redLaunch + 0.6, 0.35, 0.45);
  const bannerProgress = easeInOutCubic(clamp((t - (shiftStart + 0.3)) / 1.8, 0, 1));

  // 237 km² 在近景特写停稳时浮现，并一直陪伴到大拉远全景对比结束
  const area1700Alpha = windowAlpha(t, T_01B_02 + 1.4, T_01B_03 - 0.2, 0.45, 0.45);
  const liveArea1700 = Math.round(areaAt(XIDAN, 17, spreadMin));

  // 38 格纯图形对比矩阵：随大拉远揭示“大约是凌晨的三十八分之一”轻盈浮现并收走
  const ratioFactor = Math.round(XIDAN.areas_24[3][5] / Math.max(1, XIDAN.areas_24[17][5]));
  const matrixAlpha = windowAlpha(t, ratioStart + 0.4, T_01B_03 - 0.15, 0.4, 0.4);
  const matrixReveal = clamp((t - (ratioStart + 0.4)) / 1.25, 0, 1);

  const morphClockAlpha = windowAlpha(t, morphStart, morphEnd + 0.2, 0.4, 0.4);
  const hh = Math.floor(((hour % 24) + 24) % 24);
  const mm = Math.floor((((hour % 1) + 1) % 1) * 60);
  const morphTimeText = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  const morphAccent = hour >= 20 ? "#f59e0b" : "#f86874";

  const titleAlpha = windowAlpha(t, T_01B_04 + 0.35, T_01B_04_END + 2.2, 0.7, 0.55);

  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <BeijingStage
        manifest={MANIFEST}
        origin={XIDAN}
        hour={hour}
        spreadMin={spreadMin}
        mainOpacity={mainOpacity}
        refHour={refHour}
        refOpacity={refOpacity}
        cameraScale={cameraScale}
        cameraPan={cameraPan}
        cameraPitch={cameraPitch}
        cameraYaw={cameraYaw}
        timeSec={t}
        launchAtSec={t >= redLaunch ? redLaunch : T_01A_02 + 0.3}
        roadFlowIntro={introFlowAlpha}
        highlightOutsideBoundary={outsideGlow}
        ring5TrapGlow={ring5TrapGlow}
        ringHighlights={{
          boundary: boundaryAlpha,
          ring2: ring2Alpha,
          ring3: ring3Alpha,
          ring4: ring4Alpha,
          ring5: ring5Alpha,
          ring6: ring6Alpha,
        }}
        callouts={callouts}
        hud="none"
      />

      <CinemaClock timeText="03:00" color="#38bdf8" top={116} size={76} opacity={introClockAlpha} />

      <WordStaggerPills items={introPills} t={t} hideAt={T_01A_02 - 0.2} x={960} y={214} />

      <FocalStat
        value={liveArea0300.toLocaleString("en-US")}
        unit="km²"
        x={1330}
        y={270}
        color="#38bdf8"
        progress={area0300Alpha}
      />

      <IsochroneDiagramModal t={t} appearAt={diagramStart} hideAt={diagramEnd} accent="#38bdf8" />

      <TimeShiftBanner fromLabel="03:00" toLabel="17:00" progress={bannerProgress} opacity={bannerOpacity} />

      <FocalStat
        value={liveArea1700.toLocaleString("en-US")}
        unit="km²"
        x={1355}
        y={250}
        color="#f86874"
        progress={area1700Alpha}
      />

      <CompareBarCard
        kicker="1 小时可达面积对比"
        rows={[
          { label: "03:00 凌晨", valueText: "8,928 km²", ratio: 1.0, color: "#38bdf8", atSec: w237 },
          { label: "17:00 晚高峰", valueText: "237 km²", ratio: 237 / 8928, color: "#f86874", atSec: wRatio - 0.15 },
        ]}
        t={t}
        appearAt={w237}
        hideAt={T_01B_03 - 0.25}
        x={1355}
        y={370}
        width={380}
      />

      <RatioMatrix38
        total={ratioFactor}
        x={1358}
        y={548}
        progress={matrixAlpha}
        reveal={matrixReveal}
      />

      <CinemaClock timeText={morphTimeText} color={morphAccent} top={68} size={56} opacity={morphClockAlpha} />

      <TitleOverlay title="或许，晚高峰的北京缩小了 30 多倍？" progress={titleAlpha} top={148} />
    </div>
  );
};
