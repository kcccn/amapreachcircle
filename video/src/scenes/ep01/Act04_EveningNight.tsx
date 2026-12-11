import React from "react";
import { useCurrentFrame } from "remotion";
import { BeijingStage, type Callout, type ExtraOriginLayer, type PoeticArc } from "../../ep01/BeijingStage";
import { MANIFEST, originById } from "../../ep01/data";
import { clamp, easeInOutCubic, easeOutCubic, lerp } from "../../ep01/geo";
import { FPS, TIMELINE } from "../../ep01/timeline";
import { CinemaClock, FocalStat } from "../../ep01/ui";
import { wordSec } from "../../motion/beats";
import { CompareBarCard, EditorialVignetteStack, WordStaggerPills } from "../../motion/primitives";

const GUOMAO = originById("guomao");
const WANGJING = originById("wangjing");
const JRJ = originById("jrj");
const ZGC = originById("zgc");
const XIDAN = originById("xidan");
const ACT = TIMELINE.acts.act_04;

const tRel = (clipId: string) => TIMELINE.clipById[clipId].startSec - ACT.startSec;

const T_04A_01 = tRel("sec_04a_01"); // "到了晚上...人们从国贸(4.0)、望京(4.7)、金融街(5.3)出发..."
const T_04A_02 = tRel("sec_04a_02"); // "有人十几分钟就能到达，赶得上和家人一起吃晚饭；有人还要在五环的车流里度过一个小时。"
const T_04A_03 = tRel("sec_04a_03"); // "而另一些人，或许才刚刚开始自己的工作。"
const T_04A_04 = tRel("sec_04a_04"); // "深夜，城市渐渐安静下来。"
const T_04B_01 = tRel("sec_04b_01"); // "或许，一天之中，北京最广阔的时候..."
const T_04B_02 = tRel("sec_04b_02"); // "而当数以百万计的人醒来...这座城市却开始收缩。"
const T_04B_03 = tRel("sec_04b_03"); // "一个人的北京..."
const T_04B_04 = tRel("sec_04b_04"); // "我们很少意识到..."
const ACT_DUR = ACT.endSec - ACT.startSec;

const windowAlpha = (t: number, start: number, end: number, fadeIn = 0.5, fadeOut = 0.5) => {
  if (t < start || t > end) return 0;
  return clamp((t - start) / fadeIn, 0, 1) * clamp((end - t) / fadeOut, 0, 1);
};

export const Act04_EveningNight: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;

  const isPhaseB = t >= T_04B_01 - 0.6;
  // 先全图变蓝 + 低频膨胀 + 蓝时钟弹出，空出完整一拍（0.85s）后再进旁白“深夜，城市渐渐安静下来”！
  const nightBlueAt = T_04A_04 - 0.85;

  // 1. 时间流动（平滑 C1 连续，精准在 nightBlueAt 到达 21:30）
  let hour = 18.0;
  if (t < T_04A_03) {
    hour = 18.0;
  } else if (t < nightBlueAt) {
    hour = lerp(18.0, 21.5, easeInOutCubic((t - T_04A_03) / Math.max(1, nightBlueAt - T_04A_03)));
  } else if (t < T_04B_01) {
    hour = lerp(21.5, 27.0, easeInOutCubic((t - nightBlueAt) / Math.max(1, T_04B_01 - nightBlueAt))) % 24;
  } else if (t < T_04B_02) {
    hour = 3.0;
  } else if (t < T_04B_03) {
    // 04b_02：“而当数以百万计的人醒来…抑或是去赴一场约会时，这座城市却开始收(10.21)缩(10.54)。”
    // 前半段自然微起伏（清晨微动 -> 早高峰轻扯 -> 午间短暂回弹蓄势），最后 1.6s 突然急剧收紧，正好在“收缩”两字落到 17:30 最紧点！
    const dt = t - T_04B_02;
    if (dt < 2.6) {
      hour = lerp(3.0, 6.4, easeInOutCubic(clamp(dt / 2.6, 0, 1)));
    } else if (dt < 5.0) {
      hour = lerp(6.4, 8.6, easeInOutCubic(clamp((dt - 2.6) / 2.4, 0, 1)));
    } else if (dt < 7.2) {
      // 午间短暂回弹舒展，制造不规则蓄势感
      hour = lerp(8.6, 12.6, easeInOutCubic(clamp((dt - 5.0) / 2.2, 0, 1)));
    } else if (dt < 9.0) {
      hour = lerp(12.6, 14.4, easeInOutCubic(clamp((dt - 7.2) / 1.8, 0, 1)));
    } else if (dt < 10.6) {
      // “这座城市却开始收缩”：1.6s 内迅猛收紧至 17:30 绝对最紧点！
      const p = clamp((dt - 9.0) / 1.6, 0, 1);
      hour = lerp(14.4, 17.5, p * p * (3 - 2 * p));
    } else {
      hour = 17.5;
    }
  } else {
    hour = lerp(17.5, 23.5, easeInOutCubic((t - T_04B_03) / Math.max(1, ACT_DUR - T_04B_03)));
  }

  // 2. 两段式自然动态扩张（严丝合缝踩在文案上！）：
  //    ① 04a_01（国贸/望京/金融街）期间仅点亮三地标与锚点、镜头旋转推近，等时圈暂不展开；
  //    ② 念到 04a_02“有人十几分钟就能到达” -> 三圈同步从 0 展开至 15 min；
  //    ③ 念到“有人还要在五环的车流里度过一个小时”(T_04A_02 + 4.1s) -> 三圈同步从 15 min 实时扩张至 60 min！
  const expandTo15At = T_04A_02 - 0.1;
  const expandTo60At = T_04A_02 + 4.1;
  const expand60P = easeInOutCubic(clamp((t - expandTo60At) / 3.8, 0, 1));

  const spreadFor = (staggerSec: number) => {
    if (t < expandTo15At + staggerSec) return 0;
    const s15 = 15 * easeOutCubic(clamp((t - (expandTo15At + staggerSec)) / 2.2, 0, 1));
    return t < expandTo60At ? s15 : lerp(15, 60, expand60P);
  };

  const mainSpread = spreadFor(0.0); // 国贸
  const wjSpread = spreadFor(0.18); // 望京
  const jrjSpread = spreadFor(0.34); // 金融街

  // 在 nightBlueAt（旁白“深夜”前 0.85s）先同步切回静谧深夜蓝，空一拍再进人声！
  // 国贸(东): 琥珀金 #fbbf24 | 望京(东北): 珊瑚红 #f86874 | 金融街(西): 暮光紫蓝 #a78bfa
  const useMultiTint = t < nightBlueAt;

  const extraFadeOut = isPhaseB ? clamp((T_04B_01 + 0.8 - t) / 1.4, 0, 1) : 1;
  const extraOrigins: ExtraOriginLayer[] =
    extraFadeOut > 0.01
      ? [
          {
            origin: WANGJING,
            hour,
            spreadMin: wjSpread,
            opacity: 0.78 * extraFadeOut,
            tintRgb: useMultiTint ? [248, 104, 116] : undefined,
          },
          {
            origin: JRJ,
            hour,
            spreadMin: jrjSpread,
            opacity: 0.78 * extraFadeOut,
            tintRgb: useMultiTint ? [167, 139, 250] : undefined,
          },
        ]
      : [];

  // 3. 2.5D 电影镜头：
  //    ① 开场“到了晚上，写字楼里的灯光陆续熄灭”(0..4.2s)：等时圈未展开，镜头一边优雅偏航旋转一边推近至 1.92× 近景；
  //    ② 15 min 暖金展开期(4.2s..expandTo60At)：紧致近景缓漂（1.92 -> 1.76）；
  //    ③ 15 -> 60 min 扩张期(expandTo60At..T_04A_04)：随三圈冲向五环顺滑拉远至 1.18×；
  //    ④ 深夜 -> 04b：100% 连续无跳帧！
  const pushInEnd = T_04A_01 + 4.2;
  let cameraScale = 1.28;
  let cameraPitch = 24;
  let cameraYaw = -10;
  let cameraPan: [number, number] = [-30, 22];

  if (t < pushInEnd) {
    const p = easeInOutCubic(clamp(t / Math.max(1, pushInEnd), 0, 1));
    cameraScale = lerp(1.35, 3.15, p);
    cameraPitch = lerp(22, 34, p);
    cameraYaw = lerp(-11, -3.5, p);
    cameraPan = [lerp(-20, 46, p), lerp(18, 62, p)];
  } else if (t < expandTo60At) {
    const p = easeInOutCubic(clamp((t - pushInEnd) / Math.max(1, expandTo60At - pushInEnd), 0, 1));
    cameraScale = lerp(3.15, 2.85, p);
    cameraPitch = lerp(34, 31, p);
    cameraYaw = lerp(-3.5, -4.5, p);
    cameraPan = [lerp(46, 36, p), lerp(62, 48, p)];
  } else if (t < T_04A_04) {
    // 15 -> 60 min 扩张阶段：随三圈冲向五环，镜头同步大幅顺滑拉远至 1.18
    const p = easeInOutCubic(clamp((t - expandTo60At) / Math.max(1, T_04A_04 - expandTo60At), 0, 1));
    cameraScale = lerp(2.85, 1.18, p);
    cameraPitch = lerp(31, 22, p);
    cameraYaw = lerp(-4.5, -2.5, p);
    cameraPan = [lerp(36, 0, p), lerp(48, 8, p)];
  } else if (t < T_04B_01) {
    const p = easeInOutCubic(clamp((t - T_04A_04) / Math.max(1, T_04B_01 - T_04A_04), 0, 1));
    cameraScale = lerp(1.18, 1.06, p);
    cameraPitch = lerp(22, 12, p);
    cameraYaw = lerp(-2.5, 0, p);
    cameraPan = [0, lerp(8, 0, p)];
  } else if (t < T_04B_03) {
    // 04b_01 ~ 04b_02（最广阔 -> 收缩）：保持沉稳高空过渡，100% 连续衔接
    const p = easeInOutCubic(clamp((t - T_04B_01) / Math.max(1, T_04B_03 - T_04B_01), 0, 1));
    cameraScale = lerp(1.06, 1.12, p);
    cameraPitch = lerp(12, 16, p);
    cameraYaw = lerp(0, -4, p);
    cameraPan = [lerp(0, -14, p), lerp(0, 12, p)];
  } else {
    // 04b_03 ~ 04b_04（“出租屋到公司的二十公里 / 周末公园 / 很久没见的朋友”）：
    // 电影级 2.5D 斜视俯冲 + 优雅偏航环绕运镜（30° 低空斜视，随三条生活航线轻盈转动！）
    const p = clamp((t - T_04B_03) / Math.max(1, ACT_DUR - T_04B_03), 0, 1);
    const orbit = Math.sin(p * Math.PI); // 0 -> 1 -> 0 柔和拱起再缓缓抬升收尾
    cameraScale = lerp(1.12, 1.44, orbit);
    cameraPitch = lerp(16, 31, orbit);
    cameraYaw = lerp(-4, 7.5, easeInOutCubic(p));
    cameraPan = [lerp(-14, 22, easeInOutCubic(p)), lerp(12, -8, easeInOutCubic(p))];
  }

  // 4. 五环随“在五环的车流里度过一个小时”同步柔亮
  const ring5Alpha = windowAlpha(t, expandTo60At + 0.3, T_04A_04, 0.7, 0.8) * 0.78;

  // 5. 随讲随现的 15 min -> 60 min 实时动态数字焦点（直观呈现两类归家时间！）
  const commuteStatAlpha = windowAlpha(t, T_04A_02 + 0.1, T_04A_03 + 0.2, 0.45, 0.55);
  const commuteMin = Math.round(mainSpread);
  const commuteColor = t < expandTo60At + 0.8 ? "#FDE68A" : "#f86874";

  // 6. 04b 降饱和克制感
  const bFade = easeInOutCubic(clamp((t - (T_04B_01 - 0.8)) / 1.6, 0, 1));
  const mapSaturate = lerp(1.0, 0.72, bFade);
  const mapOpacity = lerp(1.0, 0.78, bFade);

  // 7. 极简地标只写专有名词（精准踩在国贸 / 望京 / 金融街念出瞬间）
  const callouts: Callout[] = [
    { id: "gm-tag", text: "国贸", at: GUOMAO.wgs, dx: 96, dy: 22, appearAt: T_04A_01 + 3.9, hideAt: T_04A_04 },
    { id: "wj-tag", text: "望京", at: WANGJING.wgs, dx: 92, dy: -46, appearAt: T_04A_01 + 4.6, hideAt: T_04A_04 },
    { id: "jrj-tag", text: "金融街", at: JRJ.wgs, dx: -118, dy: 34, appearAt: T_04A_01 + 5.2, hideAt: T_04A_04 },
  ];

  // 8. 04b 三条极克制发光生活轨迹拱形弧线
  const arcWindow = (start: number, dur: number, fadeEnd: number) => {
    if (t < start || t > fadeEnd) return { progress: 0, opacity: 0 };
    const progress = easeOutCubic(clamp((t - start) / dur, 0, 1));
    const opacity = clamp((t - start) / 0.5, 0, 1) * clamp((fadeEnd - t) / 1.1, 0, 1);
    return { progress, opacity };
  };

  const a1 = arcWindow(T_04B_03 + 0.8, 2.8, T_04B_04 + 1.2);
  const a2 = arcWindow(T_04B_03 + 4.4, 2.8, T_04B_04 + 1.2);
  const a3 = arcWindow(T_04B_03 + 8.0, 2.8, T_04B_04 + 1.2);

  const poeticArcs: PoeticArc[] = [
    { id: "arc-commute", from: [116.335, 40.078], to: ZGC.wgs, progress: a1.progress, opacity: a1.opacity * 0.88, archPx: 72 },
    { id: "arc-park", from: XIDAN.wgs, to: [116.392, 40.015], progress: a2.progress, opacity: a2.opacity * 0.85, archPx: 66 },
    { id: "arc-friend", from: [116.31, 39.89], to: [116.48, 39.99], progress: a3.progress, opacity: a3.opacity * 0.85, archPx: 88 },
  ];

  // 04a 开场 18:00 傍晚时钟 + nightBlueAt 瞬间同步弹出静谧蓝色 21:30 时钟，空一拍后进“深夜”旁白
  const eveningClockAlpha = windowAlpha(t, 0.35, T_04A_02 - 0.1, 0.55, 0.55);
  const flowClockAlpha = windowAlpha(t, nightBlueAt, T_04B_01 - 0.5, 0.25, 0.6);
  const hh = Math.floor(((hour % 24) + 24) % 24);
  const mm = Math.floor((((hour % 1) + 1) % 1) * 60);
  const flowTimeText = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  const flowClockColor = "#38bdf8";

  // 逐词微节拍 1：04a_01 三大商圈（国贸 / 望京 / 金融街）顶部状态胶囊同步点亮，nightBlueAt 瞬间退场！
  const hubPills = [
    { id: "h-gm", label: "国贸", atSec: wordSec("sec_04a_01", "国贸", ACT.startSec, T_04A_01 + 4.0), accent: "#fbbf24" },
    { id: "h-wj", label: "望京", atSec: wordSec("sec_04a_01", "望京", ACT.startSec, T_04A_01 + 4.8), accent: "#f86874" },
    { id: "h-jrj", label: "金融街", atSec: wordSec("sec_04a_01", "金融街", ACT.startSec, T_04A_01 + 5.4), accent: "#a78bfa" },
  ];

  // 逐词微节拍 2：04a_02 两群人的归家时间对比条（15 min 晚饭 vs 60 min 五环车流）
  const wDinner = wordSec("sec_04a_02", "十几分钟", ACT.startSec, T_04A_02 + 0.5);
  const wRing5Hr = wordSec("sec_04a_02", "五环", ACT.startSec, expandTo60At);

  // 逐词微节拍 3：04b_02 “上班 / 上学 / 见朋友 / 赴约会”四枚轻柔胶囊逐词弹亮，念到“收缩”瞬间收走！
  const wShrink = wordSec("sec_04b_02", "收缩", ACT.startSec, T_04B_02 + 10.1);
  const wakePills = [
    { id: "wk-1", label: "上班", atSec: wordSec("sec_04b_02", "上班", ACT.startSec, T_04B_02 + 3.5), accent: "#f59e0b" },
    { id: "wk-2", label: "上学", atSec: wordSec("sec_04b_02", "上学", ACT.startSec, T_04B_02 + 4.2), accent: "#f59e0b" },
    { id: "wk-3", label: "见朋友", atSec: wordSec("sec_04b_02", "见朋友", ACT.startSec, T_04B_02 + 5.5), accent: "#fb923c" },
    { id: "wk-4", label: "赴约会", atSec: wordSec("sec_04b_02", "约会", ACT.startSec, T_04B_02 + 7.8), accent: "#f86874" },
  ];

  // 逐词微节拍 4：04b_03 “一个人的北京”三张克制电影感生活微卡，与三条航线同步轻浮
  const lifeVignettes = [
    { id: "lv-1", tag: "COMMUTE", title: "出租屋 ↔ 写字楼 · 20 公里", atSec: wordSec("sec_04b_03", "出租屋", ACT.startSec, T_04B_03 + 1.4), accent: "#38bdf8" },
    { id: "lv-2", tag: "WEEKEND", title: "周末才有机会去的公园", atSec: wordSec("sec_04b_03", "公园", ACT.startSec, T_04B_03 + 5.2), accent: "#fbbf24" },
    { id: "lv-3", tag: "DISTANCE", title: "同城 · 很久没见的朋友", atSec: wordSec("sec_04b_03", "身处", ACT.startSec, T_04B_03 + 8.5), accent: "#a78bfa" },
  ];

  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <BeijingStage
        manifest={MANIFEST}
        origin={GUOMAO}
        hour={hour}
        spreadMin={mainSpread}
        mainOpacity={useMultiTint ? 0.82 : 1}
        mainTintRgb={useMultiTint ? [251, 191, 36] : undefined}
        extraOrigins={extraOrigins}
        cameraScale={cameraScale}
        cameraPan={cameraPan}
        cameraPitch={cameraPitch}
        cameraYaw={cameraYaw}
        mapSaturate={mapSaturate}
        mapOpacity={mapOpacity}
        timeSec={t}
        launchAtSec={expandTo15At}
        ringHighlights={{ ring5: ring5Alpha }}
        callouts={useMultiTint ? callouts : []}
        poeticArcs={poeticArcs}
        hud="none"
      />

      {useMultiTint && <WordStaggerPills items={hubPills} t={t} hideAt={nightBlueAt - 0.1} x={960} y={148} />}

      <CompareBarCard
        kicker="晚高峰 · 两种归家尺度"
        rows={[
          { label: "赶得上晚饭", valueText: "15 min", ratio: 0.25, color: "#fde68a", atSec: wDinner },
          { label: "五环车流里", valueText: "60 min", ratio: 1.0, color: "#f86874", atSec: wRing5Hr },
        ]}
        t={t}
        appearAt={wDinner}
        hideAt={nightBlueAt - 0.1}
        x={56}
        y={286}
        width={320}
      />

      <WordStaggerPills items={wakePills} t={t} hideAt={wShrink - 0.15} x={960} y={108} />

      <EditorialVignetteStack items={lifeVignettes} t={t} hideAt={T_04B_04 + 1.0} x={56} y={248} />

      <FocalStat
        value={String(commuteMin)}
        unit="min"
        x={1520}
        y={130}
        color={commuteColor}
        progress={commuteStatAlpha}
      />

      <CinemaClock timeText="18:00" color="#fbbf24" top={72} size={62} opacity={eveningClockAlpha} />

      <CinemaClock timeText={flowTimeText} color={flowClockColor} top={72} size={58} opacity={flowClockAlpha} />
    </div>
  );
};
