import React from "react";
import { useCurrentFrame } from "remotion";
import { BeijingStage, type Callout } from "../ep01/BeijingStage";
import { MANIFEST, originById } from "../ep01/data";
import { clamp, easeInOutCubic, easeOutCubic, lerp } from "../ep01/geo";
import { CinemaCard, CinemaHUD, ImpactTitle } from "./TacticalUI";
import { getBeatPulse, getImpactShake } from "./beats";

const ZGC = originById("zgc");
const TONGZHOU = originById("tongzhou");

interface Props {
  globalOffset: number;
  durationFrames: number;
}

export const SceneAct2Dinner: React.FC<Props> = ({ globalOffset, durationFrames }) => {
  const local = useCurrentFrame();
  const gFrame = globalOffset + local;
  const beat = getBeatPulse(gFrame);

  // 0..68: Act 2 Title 《跨城约饭》
  // 68..165: Info card + establishing oblique shot
  // 165..245 (2.67s): High-altitude 03:00 rapid collision preview (6,522 km2)
  // 245..640: Hard cut to 18:00! Mid-range push-in watching both sides get blocked downtown
  // 640..880: T+34.8m DRAMATIC CLOSE-UP PUSH into Aosen–Wangjing first contact!
  // 880..end: Pull back to reveal final 685 km2 & report card
  const isPreview03 = local >= 165 && local < 245;
  const isRush18 = local >= 245;
  const hour = isRush18 ? 18 : 3;

  const spreadMin = isPreview03
    ? 60 * easeOutCubic(clamp((local - 165) / 68, 0, 1))
    : isRush18
      ? 60 * clamp((local - 252) / 740, 0, 1)
      : 0;

  // Exact frame when 18:00 reaches 34.8 min
  const collisionFrame = Math.round(252 + (34.8 / 60) * 740); // ~681
  const hasCollided18 = isRush18 && local >= collisionFrame;

  // Dynamic 2.5D camera choreography
  let camScale = 1.45;
  let camPitch = 28;
  let camYaw = -4;
  let camPan: [number, number] = [-140, 20];

  if (local < 165) {
    const p = easeInOutCubic(clamp(local / 165, 0, 1));
    camScale = lerp(1.85, 1.35, p);
    camPitch = lerp(34, 24, p);
    camYaw = lerp(-8, -2, p);
    camPan = [lerp(-60, -140, p), lerp(30, 12, p)];
  } else if (isPreview03) {
    // High-altitude overview for 03:00 15.8m full-city collision
    camScale = 1.02;
    camPitch = 10;
    camYaw = 0;
    camPan = [-95, 10];
  } else if (local < collisionFrame - 30) {
    // Push in as both sides diverge north around downtown bottleneck
    const p = easeInOutCubic(clamp((local - 245) / (collisionFrame - 275), 0, 1));
    camScale = lerp(1.38, 1.95, p);
    camPitch = lerp(22, 32, p);
    camYaw = lerp(0, -4, p);
    camPan = [lerp(-140, -195, p), lerp(10, 48, p)];
  } else if (local < 920) {
    // Dramatic close-up push right onto Aosen–Wangjing collision point!
    const p = easeOutCubic(clamp((local - (collisionFrame - 30)) / 75, 0, 1));
    camScale = lerp(1.95, 2.75, p);
    camPitch = lerp(32, 37, p);
    camYaw = lerp(-4, -7, p);
    camPan = [lerp(-195, -245, p), lerp(48, 92, p)];
  } else {
    // Pull back for final verdict
    const p = easeInOutCubic(clamp((local - 920) / 110, 0, 1));
    camScale = lerp(2.75, 1.32, p);
    camPitch = lerp(37, 22, p);
    camYaw = lerp(-7, 0, p);
    camPan = [lerp(-245, -140, p), lerp(92, 20, p)];
  }

  const shakeTitle = getImpactShake(local, 0, 10, 12);
  const shakeCut = getImpactShake(local, 245, 12, 12);
  const shakeCollide = getImpactShake(local, collisionFrame, 15, 16);

  const frontBand =
    spreadMin > 4 && spreadMin < 59.5
      ? {
          minSec: Math.max(0, (spreadMin - 3.2) * 60),
          maxSec: spreadMin * 60,
          opacity: 0.75 + beat * 0.25,
          rgb: [186, 246, 255] as [number, number, number],
        }
      : null;

  const callouts: Callout[] = [
    { id: "tz", text: "通州北苑", at: TONGZHOU.wgs, dx: 42, dy: -28, appearAt: 68 / 30 },
    { id: "n4", text: "北四环", at: [116.385, 39.988], dx: 0, dy: -38, appearAt: 260 / 30, hideAt: (collisionFrame + 10) / 30 },
    { id: "jt", text: "京通快速", at: [116.565, 39.908], dx: 0, dy: 40, appearAt: 260 / 30, hideAt: (collisionFrame + 10) / 30 },
    {
      id: "meet",
      text: "奥森—望京",
      sub: "34.8 min 首次碰头",
      at: [116.4343, 40.0148],
      dx: 36,
      dy: -48,
      appearAt: collisionFrame / 30,
    },
  ];

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        transform: `translate(${shakeTitle.x + shakeCut.x + shakeCollide.x}px, ${shakeTitle.y + shakeCut.y + shakeCollide.y}px)`,
      }}
    >
      <BeijingStage
        manifest={MANIFEST}
        origin={ZGC}
        hour={hour}
        spreadMin={spreadMin}
        mainOpacity={1}
        mainTintRgb={[56, 189, 248]}
        extraOrigins={[
          {
            origin: TONGZHOU,
            hour,
            spreadMin,
            opacity: 0.92,
            tintRgb: [251, 146, 60],
          },
        ]}
        highlightTimeBand={frontBand}
        ringHighlights={{
          ring4: isRush18 ? 0.55 + beat * 0.2 : 0.15,
          ring5: isRush18 ? 0.42 : 0.12,
        }}
        cameraScale={camScale}
        cameraPitch={camPitch}
        cameraYaw={camYaw}
        cameraPan={camPan}
        timeSec={local / 30}
        launchAtSec={isRush18 ? 252 / 30 : 165 / 30}
        callouts={callouts}
        hud="none"
        showOriginName={local >= 68}
        horizonHaze
      />

      {(isPreview03 || isRush18) && (
        <CinemaHUD
          clockText={isPreview03 ? "03:00" : "18:00"}
          timerText={`T+${Math.round(spreadMin)} min`}
          kpiLabel="共同可达区"
          kpiValue={
            isPreview03
              ? spreadMin >= 16
                ? "6,522 km²"
                : "推进中"
              : hasCollided18
                ? `${Math.round(lerp(18, 685, clamp((spreadMin - 34.8) / 25.2, 0, 1)))} km²`
                : "0 km²"
          }
          accent={hasCollided18 ? "#FBBF24" : isPreview03 ? "#38BDF8" : "#FB923C"}
          beatPulse={beat}
        />
      )}

      <ImpactTitle
        frame={local}
        startFrame={0}
        endFrame={68}
        main="跨城约饭"
        accent="#38BDF8"
        size={88}
      />

      <CinemaCard
        frame={local}
        startFrame={72}
        endFrame={164}
        title="中关村 × 通州 · 18:00 约饭"
        accent="#38BDF8"
        position="bottomLeft"
      />

      <CinemaCard
        frame={local}
        startFrame={1020}
        endFrame={durationFrames - 12}
        title="中路受阻，双方绕道北线碰头。"
        sub="约饭，请定在望京。 · 共同可达区 -89.5%"
        accent="#FBBF24"
        position="bottomLeft"
      />
    </div>
  );
};
