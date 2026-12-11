import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { BeijingStage, type Callout } from "../ep01/BeijingStage";
import { MANIFEST, originById } from "../ep01/data";
import { clamp, easeInOutCubic, easeOutCubic, lerp } from "../ep01/geo";
import { CinemaCard, CinemaHUD, ImpactTitle } from "./TacticalUI";
import { getBeatPulse, getImpactShake } from "./beats";

const TTY = originById("tty");
const HLG = originById("hlg");
const ZGC = originById("zgc");
const GUOMAO = originById("guomao");

interface Props {
  globalOffset: number;
  durationFrames: number;
}

export const SceneAct1Huitian: React.FC<Props> = ({ globalOffset, durationFrames }) => {
  const local = useCurrentFrame();
  const gFrame = globalOffset + local;
  const beat = getBeatPulse(gFrame);

  // 0..76: Main title slam 《北京通勤大作战》 on Drop 1
  // 76..150: Act 1 Title 《早八 · 回天南下》 + low-altitude dive into Litang Rd & North 5th Ring
  // 220..560: Close-up tracking southbound advance hitting North 5th Ring wall!
  // 560..760: Dramatic pull-out revealing North 85.6% vs South 32.1% asymmetry!
  // 760..930: Whip-pan close-up south to ZGC (54.9m) & Guomao (>60m)
  // 930..end: Final report card

  const spreadMin =
    local < 220
      ? 0
      : 60 * easeOutCubic(clamp((local - 220) / 670, 0, 1));

  // Rich 2.5D multi-beat camera choreography
  let camScale = 1.65;
  let camPitch = 28;
  let camYaw = -6;
  let camPan: [number, number] = [0, 16];

  if (local < 160) {
    // Dive into Huitian / Litang Rd close-up
    const p = easeInOutCubic(clamp((local - 60) / 100, 0, 1));
    camScale = lerp(1.5, 2.95, p);
    camPitch = lerp(24, 38, p);
    camYaw = lerp(-4, -9, p);
    camPan = [lerp(0, 24, p), lerp(10, -28, p)];
  } else if (local < 560) {
    // Low-altitude tracking south along Litang Rd into North 5th Ring collision!
    const p = easeInOutCubic(clamp((local - 220) / 340, 0, 1));
    camScale = lerp(2.95, 2.55, p);
    camPitch = lerp(38, 35, p);
    camYaw = lerp(-9, -4, p);
    camPan = [lerp(24, 10, p), lerp(-28, -88, p)];
  } else if (local < 760) {
    // High-altitude pull-out revealing North 85.6% vs South 32.1%!
    const p = easeInOutCubic(clamp((local - 560) / 140, 0, 1));
    camScale = lerp(2.55, 1.05, p);
    camPitch = lerp(35, 10, p);
    camYaw = lerp(-4, 0, p);
    camPan = [lerp(10, 0, p), lerp(-88, 12, p)];
  } else {
    // Whip-pan close-up onto ZGC & Guomao
    const p = easeInOutCubic(clamp((local - 760) / 110, 0, 1));
    camScale = lerp(1.05, 2.15, p);
    camPitch = lerp(10, 32, p);
    camYaw = lerp(0, 6, p);
    camPan = [lerp(0, -16, p), lerp(12, -165, p)];
  }

  const shake1 = getImpactShake(local, 0, 14, 16);
  const shake2 = getImpactShake(local, 78, 8, 10);
  // Impact shake when southbound frontier slams into North 5th Ring around local=380
  const shakeWall = getImpactShake(local, 380, 9, 12);

  const frontBand =
    spreadMin > 4 && spreadMin < 59.5
      ? {
          minSec: Math.max(0, (spreadMin - 3.5) * 60),
          maxSec: spreadMin * 60,
          opacity: 0.8 + beat * 0.2,
          rgb: [255, 224, 130] as [number, number, number],
        }
      : null;

  const reachedZgc = spreadMin >= 54.9;
  const reachedEnd = spreadMin >= 59.6;

  // Clean, non-overlapping 3D-projected callouts tailored to current camera shot
  const callouts: Callout[] = [
    { id: "litang", text: "立汤路", at: [116.416, 40.048], dx: 64, dy: -26, appearAt: 145 / 30, hideAt: 600 / 30 },
    { id: "g6", text: "京藏 G6", at: [116.322, 40.048], dx: -110, dy: -26, appearAt: 145 / 30, hideAt: 600 / 30 },
    { id: "n5", text: "北五环", at: [116.385, 40.021], dx: 18, dy: 42, appearAt: 165 / 30, hideAt: 620 / 30 },
    {
      id: "zgc",
      text: "中关村",
      sub: reachedZgc ? "54.9 min" : undefined,
      at: ZGC.wgs,
      dx: -120,
      dy: -34,
      appearAt: 745 / 30,
    },
    {
      id: "guomao",
      text: "国贸",
      sub: reachedEnd ? ">60 min" : undefined,
      at: GUOMAO.wgs,
      dx: 54,
      dy: 26,
      appearAt: 745 / 30,
    },
  ];

  const asymOp = interpolate(local, [580, 600, 775, 795], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        transform: `translate(${shake1.x + shake2.x + shakeWall.x}px, ${shake1.y + shake2.y + shakeWall.y}px)`,
      }}
    >
      <BeijingStage
        manifest={MANIFEST}
        origin={TTY}
        hour={8}
        spreadMin={spreadMin}
        mainOpacity={1}
        refHour={local >= 150 ? 3 : null}
        refOpacity={local >= 560 && local < 770 ? 0.68 : 0.32}
        extraOrigins={[
          {
            origin: HLG,
            hour: 8,
            spreadMin,
            opacity: 0.85,
            tintRgb: [244, 63, 94],
          },
        ]}
        highlightTimeBand={frontBand}
        ringHighlights={{
          litangAnli: local >= 145 && local < 640 ? 0.9 + beat * 0.1 : 0.25,
          ring5: local >= 320 ? 0.78 + beat * 0.22 : 0.35,
          ring4: local >= 740 ? 0.45 : 0.12,
        }}
        cameraScale={camScale}
        cameraPitch={camPitch}
        cameraYaw={camYaw}
        cameraPan={camPan}
        timeSec={local / 30}
        launchAtSec={220 / 30}
        callouts={callouts}
        hud="none"
        showOriginName={local >= 120 && local < 760}
        horizonHaze
      />

      {asymOp > 0.01 && (
        <div
          style={{
            position: "absolute",
            top: 168,
            left: 56,
            opacity: asymOp,
            padding: "16px 26px",
            borderRadius: 14,
            background: "rgba(7, 11, 20, 0.78)",
            backdropFilter: "blur(18px)",
            border: "1px solid rgba(255,255,255,0.14)",
            borderLeft: "4px solid #38BDF8",
            fontFamily: '"Noto Sans SC", sans-serif',
            zIndex: 42,
          }}
        >
          <div style={{ fontSize: 18, fontWeight: 600, color: "rgba(226,232,240,0.72)", marginBottom: 6 }}>
            08:00 可达范围保留率
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 18 }}>
            <span style={{ fontSize: 36, fontWeight: 800, color: "#38BDF8" }}>北 85.6%</span>
            <span style={{ fontSize: 26, color: "#64748B" }}>/</span>
            <span style={{ fontSize: 36, fontWeight: 800, color: "#FB7185" }}>南 32.1%</span>
          </div>
        </div>
      )}

      {local >= 150 && (
        <CinemaHUD
          clockText="08:00"
          timerText={`T+${Math.round(spreadMin)} min`}
          accent="#FB7185"
          beatPulse={beat}
        />
      )}

      <ImpactTitle
        frame={local}
        startFrame={0}
        endFrame={74}
        main="北京通勤大作战"
        sub="BEIJING ISOCHRONE · 30 个地点 × 24 小时模型推演"
        accent="#FBBF24"
        size={98}
      />

      <ImpactTitle
        frame={local}
        startFrame={78}
        endFrame={146}
        main="早八 · 回天南下"
        accent="#FB7185"
        size={84}
      />

      <CinemaCard
        frame={local}
        startFrame={155}
        endFrame={315}
        title="回天 · 80 万人 · 早八南下"
        accent="#FB7185"
        position="bottomLeft"
      />

      <CinemaCard
        frame={local}
        startFrame={935}
        endFrame={durationFrames - 12}
        title="北五环一线全面受阻。"
        sub="代价：全勤奖一份。"
        accent="#FBBF24"
        position="bottomLeft"
      />
    </div>
  );
};
