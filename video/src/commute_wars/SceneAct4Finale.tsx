import React from "react";
import { interpolate, spring, useCurrentFrame } from "remotion";
import { BeijingStage } from "../ep01/BeijingStage";
import { MANIFEST, originById } from "../ep01/data";
import { clamp, easeInOutCubic, lerp } from "../ep01/geo";
import { CinemaHUD, ImpactTitle } from "./TacticalUI";
import { CW_FPS, getBeatPulse, getImpactShake } from "./beats";

const XIDAN = originById("xidan");
const GUOMAO = originById("guomao");
const ZGC = originById("zgc");

interface Props {
  globalOffset: number;
  durationFrames: number;
}

export const SceneAct4Finale: React.FC<Props> = ({ globalOffset, durationFrames }) => {
  const local = useCurrentFrame();
  const gFrame = globalOffset + local;
  const beat = getBeatPulse(gFrame);

  const hour24 = interpolate(local, [0, 450], [0, 23.99], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const hourIdx = Math.min(23, Math.floor(hour24));
  const isRush = (hour24 >= 7 && hour24 <= 9.5) || (hour24 >= 16.5 && hour24 <= 19.2);

  // Sweeping high-altitude 2.5D orbital crane pull-out
  const pOrbit = easeInOutCubic(clamp(local / 460, 0, 1));
  const camScale = lerp(1.52, 0.94, pOrbit);
  const camPitch = lerp(34, 8, pOrbit);
  const camYaw = lerp(-7, 2, pOrbit);

  const stat1Frame = 120;
  const stat2Frame = 225;
  const stat3Frame = 330;
  const dream1Frame = 460;
  const dream2Frame = 575;
  const ctaFrame = 730;

  const shake1 = getImpactShake(local, stat1Frame, 9, 10);
  const shake2 = getImpactShake(local, stat2Frame, 11, 12);
  const shake3 = getImpactShake(local, stat3Frame, 14, 14);
  const shakeDream = getImpactShake(local, dream2Frame, 12, 14);

  const mapOp = interpolate(local, [440, 470, 720, 750], [1, 0.28, 0.28, 0.18], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const ctaEnter =
    local >= ctaFrame
      ? spring({
          frame: local - ctaFrame,
          fps: CW_FPS,
          config: { damping: 16, stiffness: 200 },
        })
      : 0;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        backgroundColor: "#060911",
        transform: `translate(${shake1.x + shake2.x + shake3.x + shakeDream.x}px, ${shake1.y + shake2.y + shake3.y + shakeDream.y}px)`,
      }}
    >
      <BeijingStage
        manifest={MANIFEST}
        origin={XIDAN}
        hour={hour24}
        spreadMin={60}
        mainOpacity={0.92}
        mapOpacity={mapOp}
        extraOrigins={[
          { origin: GUOMAO, hour: hour24, spreadMin: 60, opacity: 0.65, tintRgb: [251, 146, 60] },
          { origin: ZGC, hour: hour24, spreadMin: 60, opacity: 0.55, tintRgb: [56, 189, 248] },
        ]}
        ghostOrigins={MANIFEST.origins}
        ringHighlights={{
          ring4: 0.25,
          ring5: 0.3,
        }}
        cameraScale={camScale}
        cameraPitch={camPitch}
        cameraYaw={camYaw}
        cameraPan={[0, 0]}
        timeSec={local / 30}
        hud="none"
        showOriginName={false}
        horizonHaze
      />

      {local < 455 && (
        <CinemaHUD
          clockText={`${String(hourIdx).padStart(2, "0")}:00`}
          timerText="30 个地点"
          accent={isRush ? "#FB7185" : "#38BDF8"}
          beatPulse={beat}
        />
      )}

      {/* 3 Escalating Shock Numbers in reverse order */}
      <ImpactTitle frame={local} startFrame={stat1Frame} endFrame={stat2Frame - 10} main="国贸 -86.8%" accent="#FB923C" size={104} />
      <ImpactTitle frame={local} startFrame={stat2Frame} endFrame={stat3Frame - 10} main="金融街 -94.6%" accent="#FB7185" size={112} />
      <ImpactTitle frame={local} startFrame={stat3Frame} endFrame={445} main="西单 -95.0%" accent="#F43F5E" size={122} />

      {/* Two-beat JOJO tribute */}
      <ImpactTitle frame={local} startFrame={dream1Frame} endFrame={dream2Frame - 4} main="我有一个梦想——" accent="#FBBF24" size={88} />
      <ImpactTitle frame={local} startFrame={dream2Frame} endFrame={ctaFrame - 12} main="早八一小时，能到国贸。" accent="#FBBF24" size={92} />

      {local >= ctaFrame && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 28,
            opacity: ctaEnter,
            transform: `translateY(${(1 - ctaEnter) * 24}px)`,
            fontFamily: '"Noto Sans SC", "Inter", sans-serif',
            zIndex: 48,
          }}
        >
          <div
            style={{
              fontSize: 64,
              fontWeight: 800,
              color: "#FFFFFF",
              letterSpacing: "0.05em",
              textAlign: "center",
              textShadow: "0 8px 36px rgba(0,0,0,0.95)",
            }}
          >
            你家通勤要多久？
          </div>
          <div
            style={{
              padding: "14px 38px",
              borderRadius: 14,
              background: "rgba(251, 191, 36, 0.14)",
              border: "1.5px solid rgba(251, 191, 36, 0.7)",
              fontSize: 38,
              fontWeight: 800,
              color: "#FBBF24",
              letterSpacing: "0.06em",
              boxShadow: "0 0 36px rgba(251, 191, 36, 0.22)",
            }}
          >
            评论区报上起点和终点
          </div>

          <div
            style={{
              position: "absolute",
              bottom: 44,
              fontSize: 18,
              fontWeight: 500,
              color: "rgba(203, 213, 225, 0.72)",
              letterSpacing: "0.04em",
            }}
          >
            © OpenStreetMap contributors · BPR 分时拥堵模型推演
          </div>
        </div>
      )}
    </div>
  );
};
