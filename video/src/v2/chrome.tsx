import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import type { City } from "../types";
import { shortName } from "../logic/names";

export const ACCENT: Record<string, string> = {
  amber: "#FFB52E",
  cyan: "#4DE2F7",
  crimson: "#FF785A",
  gold: "#FFD046",
  emerald: "#5BE3B0",
};

export const BG = "#060B16";

/** 极简暗夜章节转场卡：纯底色 + 居中大号章节名 + 一行副标题，淡入淡出。 */
export const ChapterCard: React.FC<{
  title: string;
  subtitle?: string;
  accent?: string;
  durationInFrames: number;
  kicker?: string;
}> = ({ title, subtitle, accent = "#FFB52E", durationInFrames, kicker }) => {
  const frame = useCurrentFrame();
  const fin = Math.min(14, Math.max(4, Math.round(durationInFrames * 0.18)));
  const fout = Math.min(14, Math.max(4, Math.round(durationInFrames * 0.18)));
  const op = Math.min(
    interpolate(frame, [0, fin], [0, 1], { extrapolateRight: "clamp" }),
    interpolate(frame, [durationInFrames - fout, durationInFrames - 1], [1, 0], {
      extrapolateLeft: "clamp",
    })
  );
  const rule = interpolate(frame, [fin, Math.max(fin + 1, Math.round(durationInFrames * 0.55))], [0, 1], {
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill style={{ background: BG, alignItems: "center", justifyContent: "center" }}>
      <div style={{ opacity: op, textAlign: "center", fontFamily: "'Noto Sans SC', Inter, sans-serif" }}>
        {kicker && (
          <div style={{ color: accent, fontSize: 24, fontWeight: 700, letterSpacing: 8, marginBottom: 22 }}>
            {kicker}
          </div>
        )}
        <div style={{ color: "#F8FAFC", fontSize: 88, fontWeight: 800, letterSpacing: 6 }}>{title}</div>
        <div
          style={{
            height: 2,
            width: 620 * rule,
            margin: "34px auto 0",
            background: `linear-gradient(90deg, transparent, ${accent}, transparent)`,
          }}
        />
        {subtitle && (
          <div style={{ color: "rgba(248,250,252,0.66)", fontSize: 30, marginTop: 30, letterSpacing: 2 }}>
            {subtitle}
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};

/** 左上城市标题：排名徽章 + 城市名 + 省份 + 一行注解。 */
export const CityHeading: React.FC<{
  city?: City;
  rankText?: string;
  name?: string;
  province?: string;
  subtitle?: string;
  accent?: string;
  /** 隐藏真实城名（第一章第 1 名悬念） */
  hidden?: boolean;
}> = ({ city, rankText, name, province, subtitle, accent = "#FFB52E", hidden }) => {
  const frame = useCurrentFrame();
  const op = interpolate(frame, [0, 10], [0, 1], { extrapolateRight: "clamp" });
  const x = interpolate(frame, [0, 10], [-14, 0], { extrapolateRight: "clamp" });
  const rankLabel = rankText ?? (city ? `第 ${city.rank} 名` : "");
  const cityName = hidden ? "？？？" : name ?? (city ? shortName(city.name) : "");
  const prov = hidden || city?.is_municipality ? undefined : province ?? city?.province;
  return (
    <div
      style={{
        position: "absolute",
        top: 32,
        left: 48,
        opacity: op,
        transform: `translateX(${x}px)`,
        fontFamily: "'Noto Sans SC', Inter, sans-serif",
        display: "flex",
        flexDirection: "column",
        gap: 8,
        maxWidth: 1200,
      }}
    >
      <div style={{ display: "flex", alignItems: "baseline", gap: 16 }}>
        {rankLabel && (
          <span
            style={{
              background: accent,
              color: BG,
              fontWeight: 800,
              fontSize: 26,
              padding: "4px 14px",
              borderRadius: 8,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {rankLabel}
          </span>
        )}
        <span style={{ color: "#FFFFFF", fontSize: 56, fontWeight: 800, letterSpacing: 2 }}>
          {cityName}
        </span>
        {prov && (
          <span style={{ color: "rgba(255,255,255,0.62)", fontSize: 24, fontWeight: 500 }}>{prov}</span>
        )}
      </div>
      {subtitle && (
        <div style={{ color: "rgba(248,250,252,0.78)", fontSize: 24, lineHeight: 1.35 }}>{subtitle}</div>
      )}
    </div>
  );
};

/** 页面下方（字幕安全区之上）的说明胶囊。 */
export const CaptionPill: React.FC<{
  children: React.ReactNode;
  accent?: string;
  bottom?: number;
  opacity?: number;
}> = ({ children, accent = "#FFB52E", bottom = 300, opacity = 1 }) => (
  <div
    style={{
      position: "absolute",
      bottom,
      left: "50%",
      transform: "translateX(-50%)",
      opacity,
      background: "rgba(10, 14, 22, 0.82)",
      border: `1px solid ${accent}66`,
      borderRadius: 999,
      padding: "8px 24px",
      color: "rgba(248,250,252,0.92)",
      fontSize: 22,
      fontFamily: "'Noto Sans SC', Inter, sans-serif",
      fontVariantNumeric: "tabular-nums",
      whiteSpace: "nowrap",
    }}
  >
    {children}
  </div>
);
