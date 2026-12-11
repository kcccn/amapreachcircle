import React from "react";
import { useCurrentFrame } from "remotion";
import { BeijingStage, type Callout } from "../ep01/BeijingStage";
import { MANIFEST, originById } from "../ep01/data";
import { clamp, easeInOutCubic, easeOutCubic, lerp } from "../ep01/geo";
import { CinemaCard, CinemaHUD, ImpactTitle, WechatCard } from "./TacticalUI";
import { getBeatPulse, getImpactShake } from "./beats";

const ZGC = originById("zgc");
const PKX = originById("pkx");

interface Props {
  globalOffset: number;
  pianoInLocal: number;
  boomLocal: number;
  durationFrames: number;
}

/** Sleek dark-glass radar flight widget (Dalian DLC -> Beijing Daxing PKX; zero map borders) */
const RadarFlightWidget: React.FC<{
  progress: number;
  landed: boolean;
  beatPulse: number;
}> = ({ progress, landed, beatPulse }) => {
  const p = clamp(progress, 0, 1);
  const x0 = 370,
    y0 = 78;
  const cx = 225,
    cy = 24;
  const x1 = 76,
    y1 = 186;
  const mt = 1 - p;
  const px = mt * mt * x0 + 2 * mt * p * cx + p * p * x1;
  const py = mt * mt * y0 + 2 * mt * p * cy + p * p * y1;
  const dx = 2 * mt * (cx - x0) + 2 * p * (x1 - cx);
  const dy = 2 * mt * (cy - y0) + 2 * p * (y1 - cy);
  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const accent = landed ? "#4ADE80" : "#FBBF24";

  return (
    <div
      style={{
        position: "absolute",
        top: 44,
        left: 56,
        width: 456,
        padding: "18px 22px",
        borderRadius: 18,
        background: "rgba(9, 14, 26, 0.80)",
        backdropFilter: "blur(20px)",
        border: `1px solid ${landed ? "rgba(74,222,128,0.5)" : "rgba(251,191,36,0.35)"}`,
        boxShadow: `0 18px 48px rgba(0,0,0,0.55), 0 0 ${14 + beatPulse * 14}px ${accent}25`,
        fontFamily: '"Noto Sans SC", "Inter", sans-serif',
        zIndex: 42,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
        <span style={{ fontSize: 21, fontWeight: 800, color: "#F8FAFC" }}>
          大连 DLC → 北京大兴 PKX
        </span>
        <span
          style={{
            padding: "3px 10px",
            borderRadius: 999,
            background: landed ? "rgba(74,222,128,0.22)" : "rgba(251,191,36,0.18)",
            color: accent,
            fontSize: 15,
            fontWeight: 700,
          }}
        >
          {landed ? "已落地" : "飞行中"}
        </span>
      </div>

      <svg width={412} height={214} viewBox="0 0 430 220" style={{ display: "block" }}>
        <circle cx={76} cy={186} r={65} fill="none" stroke="rgba(255,255,255,0.08)" />
        <circle cx={76} cy={186} r={140} fill="none" stroke="rgba(255,255,255,0.06)" />
        <circle cx={76} cy={186} r={220} fill="none" stroke="rgba(255,255,255,0.04)" />

        <path
          d={`M ${x0} ${y0} Q ${cx} ${cy} ${x1} ${y1}`}
          fill="none"
          stroke="rgba(255,255,255,0.18)"
          strokeWidth={2}
          strokeDasharray="6 6"
        />
        <path
          d={`M ${x0} ${y0} Q ${cx} ${cy} ${x1} ${y1}`}
          fill="none"
          stroke={accent}
          strokeWidth={3.5}
          pathLength={100}
          strokeDasharray={`${p * 100} 100`}
        />

        <circle cx={x0} cy={y0} r={5} fill="#FFFFFF" stroke="#FBBF24" strokeWidth={2} />
        <text x={x0 - 10} y={y0 - 12} fill="#CBD5E1" fontSize={16} fontWeight={700} textAnchor="end">
          大连周水子
        </text>
        <circle cx={x1} cy={y1} r={landed ? 8 : 5} fill={accent} stroke="#FFFFFF" strokeWidth={2} />
        <text x={x1 + 14} y={y1 + 6} fill="#FFFFFF" fontSize={17} fontWeight={800}>
          北京大兴
        </text>

        <g transform={`translate(${px}, ${py}) rotate(${angleDeg})`}>
          <polygon points="11,0 -7,-6 -4,0 -7,6" fill="#FFFFFF" />
        </g>
      </svg>

      <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 4 }}>
        <div style={{ flex: 1, height: 5, background: "rgba(255,255,255,0.12)", borderRadius: 99 }}>
          <div style={{ width: `${p * 100}%`, height: "100%", background: accent, borderRadius: 99 }} />
        </div>
        <span style={{ fontSize: 16, fontWeight: 700, color: accent, fontVariantNumeric: "tabular-nums" }}>
          {Math.round(p * 60)} / 60 min
        </span>
      </div>
    </div>
  );
};

export const SceneAct3Airport: React.FC<Props> = ({
  globalOffset,
  pianoInLocal,
  boomLocal,
  durationFrames,
}) => {
  const local = useCurrentFrame();
  const gFrame = globalOffset + local;
  const beat = getBeatPulse(gFrame);

  const landFrame = 820;
  const isRacing = local >= boomLocal;
  const landed = local >= landFrame;

  const progress = isRacing ? clamp((local - boomLocal) / (landFrame - boomLocal), 0, 1) : 0;
  const spreadMin = progress * 60;

  // Iconic JOJO color-inversion flash right at 3:45 piano entry!
  const jojoFlash =
    local >= pianoInLocal && local < pianoInLocal + 16
      ? Math.sin(((local - pianoInLocal) / 16) * Math.PI)
      : 0;

  // Dynamic 2.5D camera:
  // 1) Piano solo: tight close-up on ZGC (2.8x pitch 40) -> dramatic pull back to show full corridor
  // 2) Racing (3:55 boom): low-altitude southbound chase camera following frontier from W 4th -> S 4th -> S 5th!
  // 3) Landing: pull out to reveal massive 31.5 km gap between South 5th Ring & Daxing Airport!
  let camScale = 2.8;
  let camPitch = 40;
  let camYaw = -8;
  let camPan: [number, number] = [60, 40];

  if (local < boomLocal) {
    const p = easeInOutCubic(clamp((local - pianoInLocal) / (boomLocal - pianoInLocal), 0, 1));
    camScale = lerp(2.85, 2.25, p);
    camPitch = lerp(40, 34, p);
    camYaw = lerp(-8, -4, p);
    camPan = [lerp(60, 110, p), lerp(40, -10, p)];
  } else if (!landed) {
    // Southbound chase camera tracking the advancing red frontier!
    const p = easeInOutCubic(progress);
    camScale = lerp(2.35, 2.05, p);
    camPitch = lerp(35, 32, p);
    camYaw = lerp(-4, 3, p);
    camPan = [lerp(110, 140, p), lerp(-10, -210, p)];
  } else {
    // Dramatic reveal of the 31.5 km gap to PKX!
    const p = easeOutCubic(clamp((local - landFrame) / 55, 0, 1));
    camScale = lerp(2.05, 1.38, p);
    camPitch = lerp(32, 22, p);
    camYaw = lerp(3, 0, p);
    camPan = [lerp(140, 155, p), lerp(-210, -240, p)];
  }

  const shakePiano = getImpactShake(local, pianoInLocal, 12, 14);
  const shakeBoom = getImpactShake(local, boomLocal, 15, 16);
  const shakeLand = getImpactShake(local, landFrame, 12, 14);

  const frontBand =
    spreadMin > 4 && spreadMin < 59.5
      ? {
          minSec: Math.max(0, (spreadMin - 3.5) * 60),
          maxSec: spreadMin * 60,
          opacity: 0.8 + beat * 0.2,
          rgb: [255, 224, 130] as [number, number, number],
        }
      : null;

  const callouts: Callout[] = [
    {
      id: "wks",
      text: "五棵松",
      sub: "29.5 min",
      at: [116.274, 39.907],
      dx: -135,
      dy: 0,
      appearAt: (boomLocal + (29.5 / 60) * (landFrame - boomLocal)) / 30,
      hideAt: (boomLocal + (49.5 / 60) * (landFrame - boomLocal)) / 30,
    },
    {
      id: "ft",
      text: "丰台科技园",
      sub: "49.5 min",
      at: [116.2975, 39.8256],
      dx: -155,
      dy: 0,
      appearAt: (boomLocal + (49.5 / 60) * (landFrame - boomLocal)) / 30,
      hideAt: landFrame / 30,
    },
    {
      id: "s5",
      text: "南五环",
      sub: "59.3 min",
      at: [116.328, 39.786],
      dx: 48,
      dy: -28,
      appearAt: landFrame / 30,
    },
    {
      id: "pkx",
      text: "大兴国际机场",
      sub: "航班已落地",
      at: PKX.wgs,
      dx: 42,
      dy: 14,
      appearAt: landFrame / 30,
    },
  ];

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        transform: `translate(${shakePiano.x + shakeBoom.x + shakeLand.x}px, ${shakePiano.y + shakeBoom.y + shakeLand.y}px)`,
        filter:
          jojoFlash > 0.05
            ? `hue-rotate(${Math.round(jojoFlash * 220)}deg) saturate(${1 + jojoFlash * 2.2}) contrast(${1 + jojoFlash * 0.45})`
            : undefined,
      }}
    >
      <BeijingStage
        manifest={MANIFEST}
        origin={ZGC}
        hour={18}
        spreadMin={spreadMin}
        mainOpacity={1}
        mapOpacity={local < pianoInLocal ? 0.35 : 1}
        highlightTimeBand={frontBand}
        ringHighlights={{
          ring4: isRacing ? 0.45 : 0.15,
          ring5: isRacing ? 0.8 + beat * 0.2 : 0.25,
        }}
        straightCompare={
          landed
            ? {
                from: [116.328, 39.786],
                to: PKX.wgs,
                progress: easeOutCubic(clamp((local - landFrame) / 36, 0, 1)),
                opacity: 1,
                label: "距大兴机场 31.5 km",
              }
            : null
        }
        cameraScale={camScale}
        cameraPitch={camPitch}
        cameraYaw={camYaw}
        cameraPan={camPan}
        timeSec={local / 30}
        launchAtSec={boomLocal / 30}
        callouts={callouts}
        hud="none"
        showOriginName={local >= pianoInLocal}
        horizonHaze
      />

      {isRacing && <RadarFlightWidget progress={progress} landed={landed} beatPulse={beat} />}

      <WechatCard frame={local} msg1Frame={landFrame + 16} msg2Frame={landFrame + 56} />

      {local >= pianoInLocal + 85 && (
        <CinemaHUD
          clockText="18:00"
          timerText={`T+${Math.round(spreadMin)} min`}
          accent={landed ? "#FB7185" : "#FBBF24"}
          beatPulse={beat}
        />
      )}

      <ImpactTitle
        frame={local}
        startFrame={pianoInLocal + 4}
        endFrame={pianoInLocal + 110}
        main="处刑时刻"
        accent="#FBBF24"
        size={104}
      />

      <CinemaCard
        frame={local}
        startFrame={pianoInLocal + 115}
        endFrame={boomLocal - 8}
        title="18:00 · 同时出发"
        sub="大连直飞大兴 · 空中约 1 小时"
        accent="#FBBF24"
        position="bottomLeft"
      />

      <CinemaCard
        frame={local}
        startFrame={landFrame + 82}
        endFrame={durationFrames - 10}
        title="朋友落地了，你还在南五环。"
        accent="#FB7185"
        position="bottomCenter"
      />
    </div>
  );
};
