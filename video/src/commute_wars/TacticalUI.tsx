import React from "react";
import { interpolate, spring } from "remotion";
import { CW_FPS } from "./beats";

const FONT = '"Noto Sans SC", "Inter", -apple-system, BlinkMacSystemFont, sans-serif';

/** Cinema-grade minimalist top-right clock + elapsed timer + area KPI */
export const CinemaHUD: React.FC<{
  clockText: string;
  timerText?: string;
  kpiLabel?: string;
  kpiValue?: string;
  accent?: string;
  beatPulse?: number;
}> = ({ clockText, timerText, kpiLabel, kpiValue, accent = "#38BDF8", beatPulse = 0 }) => {
  return (
    <div
      style={{
        position: "absolute",
        top: 44,
        right: 56,
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-end",
        gap: 10,
        fontFamily: FONT,
        zIndex: 40,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          gap: 16,
          padding: "10px 22px",
          borderRadius: 12,
          background: "rgba(7, 11, 20, 0.68)",
          backdropFilter: "blur(16px)",
          border: "1px solid rgba(255, 255, 255, 0.14)",
          boxShadow: `0 10px 30px rgba(0,0,0,0.45), 0 0 ${12 + beatPulse * 14}px ${accent}33`,
        }}
      >
        <span
          style={{
            fontSize: 38,
            fontWeight: 800,
            color: "#F8FAFC",
            letterSpacing: "0.04em",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {clockText}
        </span>
        {timerText && (
          <span
            style={{
              fontSize: 26,
              fontWeight: 700,
              color: accent,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {timerText}
          </span>
        )}
      </div>

      {kpiValue && (
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            gap: 10,
            padding: "6px 18px",
            borderRadius: 10,
            background: "rgba(7, 11, 20, 0.56)",
            backdropFilter: "blur(12px)",
            border: "1px solid rgba(255, 255, 255, 0.10)",
          }}
        >
          {kpiLabel && (
            <span style={{ fontSize: 17, fontWeight: 500, color: "rgba(226,232,240,0.72)" }}>
              {kpiLabel}
            </span>
          )}
          <span
            style={{
              fontSize: 34,
              fontWeight: 800,
              color: "#FFFFFF",
              fontVariantNumeric: "tabular-nums",
              textShadow: `0 0 18px ${accent}55`,
            }}
          >
            {kpiValue}
          </span>
        </div>
      )}
    </div>
  );
};

/** Apple/documentary-grade sleek frosted card (<=15 chars) */
export const CinemaCard: React.FC<{
  frame: number;
  startFrame: number;
  endFrame: number;
  title: string;
  sub?: string;
  accent?: string;
  position?: "bottomLeft" | "bottomCenter" | "topLeft";
}> = ({ frame, startFrame, endFrame, title, sub, accent = "#38BDF8", position = "bottomLeft" }) => {
  if (frame < startFrame || frame > endFrame) return null;
  const enter = spring({
    frame: frame - startFrame,
    fps: CW_FPS,
    config: { damping: 16, stiffness: 260, mass: 0.7 },
  });
  const exit = interpolate(frame, [endFrame - 7, endFrame], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const opacity = Math.min(enter, exit);

  const posStyle: React.CSSProperties =
    position === "topLeft"
      ? { top: 48, left: 56, transform: `translateY(${(1 - enter) * -18}px)` }
      : position === "bottomCenter"
        ? { bottom: 68, left: "50%", transform: `translateX(-50%) translateY(${(1 - enter) * 20}px)` }
        : { bottom: 68, left: 56, transform: `translateX(${(1 - enter) * -28}px)` };

  return (
    <div
      style={{
        position: "absolute",
        ...posStyle,
        opacity,
        padding: "18px 28px",
        borderRadius: 14,
        background: "rgba(7, 11, 20, 0.76)",
        backdropFilter: "blur(20px)",
        border: "1px solid rgba(255, 255, 255, 0.14)",
        borderLeft: `4px solid ${accent}`,
        boxShadow: "0 18px 48px rgba(0, 0, 0, 0.6)",
        fontFamily: FONT,
        zIndex: 42,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          fontSize: 38,
          fontWeight: 800,
          color: "#F8FAFC",
          letterSpacing: "0.03em",
          lineHeight: 1.25,
          whiteSpace: "nowrap",
        }}
      >
        {title}
      </div>
      {sub && (
        <div
          style={{
            marginTop: 6,
            fontSize: 22,
            fontWeight: 600,
            color: accent,
            letterSpacing: "0.03em",
            fontVariantNumeric: "tabular-nums",
            whiteSpace: "nowrap",
          }}
        >
          {sub}
        </div>
      )}
    </div>
  );
};

/** High-impact cinema title slam with clean chromatic flash */
export const ImpactTitle: React.FC<{
  frame: number;
  startFrame: number;
  endFrame: number;
  main: string;
  sub?: string;
  accent?: string;
  size?: number;
}> = ({ frame, startFrame, endFrame, main, sub, accent = "#FBBF24", size = 96 }) => {
  if (frame < startFrame || frame > endFrame) return null;
  const dt = frame - startFrame;
  const slam = spring({
    frame: dt,
    fps: CW_FPS,
    config: { damping: 13, stiffness: 310, mass: 0.65 },
  });
  const scale = interpolate(slam, [0, 1], [1.35, 1]);
  const exit = interpolate(frame, [endFrame - 6, endFrame], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const chroma = Math.max(0, 1 - dt / 10) * 5;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        opacity: Math.min(1, dt / 3) * exit,
        transform: `scale(${scale})`,
        zIndex: 48,
        pointerEvents: "none",
        fontFamily: FONT,
      }}
    >
      <div
        style={{
          fontSize: size,
          fontWeight: 800,
          color: "#FFFFFF",
          letterSpacing: "0.08em",
          textShadow: `${-chroma}px 0 0 rgba(56,189,248,0.85), ${chroma}px 0 0 rgba(244,63,94,0.85), 0 12px 44px rgba(0,0,0,0.92)`,
          textAlign: "center",
          padding: "0 48px",
        }}
      >
        {main}
      </div>
      {sub && (
        <div
          style={{
            marginTop: 18,
            padding: "8px 24px",
            borderRadius: 999,
            background: "rgba(7, 11, 20, 0.78)",
            backdropFilter: "blur(12px)",
            border: `1px solid ${accent}88`,
            fontSize: 22,
            fontWeight: 600,
            color: accent,
            letterSpacing: "0.1em",
          }}
        >
          {sub}
        </div>
      )}
    </div>
  );
};

/** Realistic sleek dark-mode mobile chat notification card for Act 3 */
export const WechatCard: React.FC<{
  frame: number;
  msg1Frame: number;
  msg2Frame: number;
}> = ({ frame, msg1Frame, msg2Frame }) => {
  if (frame < msg1Frame) return null;
  const cardIn = spring({
    frame: frame - msg1Frame,
    fps: CW_FPS,
    config: { damping: 16, stiffness: 260 },
  });
  const m2 =
    frame >= msg2Frame
      ? spring({
          frame: frame - msg2Frame,
          fps: CW_FPS,
          config: { damping: 15, stiffness: 300 },
        })
      : 0;

  return (
    <div
      style={{
        position: "absolute",
        left: 56,
        bottom: 174,
        width: 456,
        padding: "20px 22px",
        borderRadius: 20,
        background: "rgba(15, 20, 32, 0.86)",
        backdropFilter: "blur(22px)",
        border: "1px solid rgba(255, 255, 255, 0.14)",
        boxShadow: "0 20px 56px rgba(0, 0, 0, 0.68)",
        opacity: cardIn,
        transform: `translateY(${(1 - cardIn) * 26}px)`,
        fontFamily: FONT,
        zIndex: 44,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 14,
          paddingBottom: 10,
          borderBottom: "1px solid rgba(255,255,255,0.08)",
          fontSize: 16,
          color: "rgba(226,232,240,0.65)",
          fontWeight: 600,
        }}
      >
        <span>微信 · 朋友</span>
        <span>19:00</span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div
          style={{
            alignSelf: "flex-start",
            background: "rgba(255,255,255,0.94)",
            color: "#0F172A",
            padding: "12px 18px",
            borderRadius: "16px 16px 16px 4px",
            fontSize: 26,
            fontWeight: 700,
          }}
        >
          我到了，你在哪？
        </div>

        {frame >= msg2Frame && (
          <div
            style={{
              alignSelf: "flex-end",
              opacity: m2,
              transform: `scale(${0.88 + 0.12 * m2})`,
              background: "#95EC69",
              color: "#052E16",
              padding: "12px 22px",
              borderRadius: "16px 16px 4px 16px",
              fontSize: 28,
              fontWeight: 800,
            }}
          >
            快到了
          </div>
        )}
      </div>
    </div>
  );
};
