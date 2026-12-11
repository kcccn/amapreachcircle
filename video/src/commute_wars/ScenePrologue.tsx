import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { BeijingStage } from "../ep01/BeijingStage";
import { MANIFEST, originById } from "../ep01/data";
import { clamp, easeInOutCubic, easeOutCubic, lerp } from "../ep01/geo";
import { CinemaHUD } from "./TacticalUI";
import { getBeatPulse, getImpactShake } from "./beats";

const XIDAN = originById("xidan");

interface Props {
  globalOffset: number;
}

export const ScenePrologue: React.FC<Props> = ({ globalOffset }) => {
  const local = useCurrentFrame();
  const gFrame = globalOffset + local;
  const beat = getBeatPulse(gFrame);

  // 0..210: 03:00 dramatic low-altitude close-up on Xidan -> rocket pull-out to full Beijing
  // 210..466: 18:00 violent dive-in crush inside clean 03:00 reference outline
  const isEvening = local >= 210;

  // Dynamic 2.5D camera: Close-up 3.2x pitch 40 -> Pull-out 0.96x pitch 8 -> Dive-in 2.35x pitch 34
  let camScale = 3.2;
  let camPitch = 40;
  let camYaw = -10;
  let camPan: [number, number] = [0, 44];

  if (!isEvening) {
    const p = easeInOutCubic(clamp((local - 28) / 172, 0, 1));
    camScale = lerp(3.2, 0.96, p);
    camPitch = lerp(40, 8, p);
    camYaw = lerp(-10, 0, p);
    camPan = [0, lerp(44, 0, p)];
  } else {
    const pDive = easeOutCubic(clamp((local - 210) / 56, 0, 1));
    const pHold = clamp((local - 266) / 200, 0, 1);
    camScale = lerp(0.96, 2.35, pDive) - pHold * 0.25;
    camPitch = lerp(8, 34, pDive) - pHold * 4;
    camYaw = lerp(0, 7, pDive) - pHold * 3;
    camPan = [0, lerp(0, 32, pDive)];
  }

  const spreadMin = !isEvening
    ? 60 * easeOutCubic(clamp((local - 10) / 185, 0, 1))
    : 60 * easeOutCubic(clamp((local - 222) / 68, 0, 1));

  const hour = !isEvening ? 3 : 18;
  const shake = getImpactShake(local, 210, 12, 14);

  // Frontline laser tip highlight (last 3.5 minutes of advancing frontier!)
  const frontBand =
    spreadMin > 4 && spreadMin < 59.5
      ? {
          minSec: Math.max(0, (spreadMin - 3.5) * 60),
          maxSec: spreadMin * 60,
          opacity: 0.78 + beat * 0.22,
          rgb: (!isEvening ? [186, 246, 255] : [255, 224, 130]) as [number, number, number],
        }
      : null;

  const areaDisplay = !isEvening
    ? Math.round(lerp(120, XIDAN.area_0300_60m, clamp((local - 10) / 185, 0, 1)))
    : Math.round(lerp(XIDAN.area_0300_60m, XIDAN.area_1800_60m, easeOutCubic(clamp((local - 210) / 52, 0, 1))));

  const accent = isEvening ? "#F43F5E" : "#38BDF8";

  const cap1Op = interpolate(local, [16, 28, 192, 206], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const cap2Op = interpolate(local, [240, 252, 444, 462], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        transform: `translate(${shake.x}px, ${shake.y}px)`,
      }}
    >
      <BeijingStage
        manifest={MANIFEST}
        origin={XIDAN}
        hour={hour}
        spreadMin={spreadMin}
        mainOpacity={1}
        roadFlowIntro={!isEvening ? clamp(1 - local / 70, 0, 1) : 0}
        refHour={isEvening ? 3 : null}
        refOpacity={isEvening ? 0.62 : 0}
        highlightTimeBand={frontBand}
        ringHighlights={{
          ring4: isEvening ? 0.55 + beat * 0.25 : 0.15,
          ring5: isEvening ? 0.35 : 0.12,
        }}
        cameraScale={camScale}
        cameraPitch={camPitch}
        cameraYaw={camYaw}
        cameraPan={camPan}
        timeSec={local / 30}
        launchAtSec={isEvening ? 222 / 30 : 10 / 30}
        hud="none"
        showOriginName
        horizonHaze
      />

      <CinemaHUD
        clockText={isEvening ? "18:00" : "03:00"}
        timerText={`T+${Math.round(spreadMin)} min`}
        kpiLabel="1 小时可达面积"
        kpiValue={`${areaDisplay.toLocaleString()} km²`}
        accent={accent}
        beatPulse={beat}
      />

      {cap1Op > 0.01 && (
        <div
          style={{
            position: "absolute",
            bottom: 84,
            left: 0,
            right: 0,
            textAlign: "center",
            opacity: cap1Op,
            fontFamily: '"Noto Sans SC", sans-serif',
            fontSize: 56,
            fontWeight: 800,
            color: "#F8FAFC",
            letterSpacing: "0.06em",
            textShadow: "0 8px 34px rgba(0,0,0,0.95)",
            zIndex: 42,
          }}
        >
          凌晨 3 点，一小时横跨北京。
        </div>
      )}

      {cap2Op > 0.01 && (
        <div
          style={{
            position: "absolute",
            bottom: 84,
            left: 0,
            right: 0,
            textAlign: "center",
            opacity: cap2Op,
            fontFamily: '"Noto Sans SC", sans-serif',
            fontSize: 58,
            fontWeight: 800,
            color: "#F8FAFC",
            letterSpacing: "0.06em",
            textShadow: "0 8px 34px rgba(0,0,0,0.95)",
            zIndex: 42,
          }}
        >
          傍晚 6 点，只剩<span style={{ color: "#FB7185" }}>二十分之一</span>。
        </div>
      )}
    </div>
  );
};
