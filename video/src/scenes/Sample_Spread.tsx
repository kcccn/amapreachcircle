import React from "react";
import { AbsoluteFill } from "remotion";
import type { Ranking } from "../types";
import { SpreadingIsochrone, type MapPalette, type MapTheme } from "../components/SpreadingIsochrone";

const ACCENT: Record<MapPalette, string> = {
  amber: "#FFB52E",
  cyan: "#4DE2F7",
  crimson: "#FF785A",
  gold: "#FFD046",
  emerald: "#5BE3B0",
};

const SampleCard: React.FC<{
  adcode: string;
  cityName: string;
  province: string;
  rank: number;
  theme: MapTheme;
  palette: MapPalette;
  chapterLabel: string;
}> = ({ adcode, cityName, province, rank, theme, palette, chapterLabel }) => {
  const isDark = theme === "dark";
  const accent = isDark ? ACCENT[palette] : palette === "cyan" ? "#16629B" : "#C24A1C";

  return (
    <AbsoluteFill style={{ background: isDark ? "#060B16" : "#F3F0E8" }}>
      <SpreadingIsochrone
        adcode={adcode}
        width={1920}
        height={1080}
        startFrame={10}
        endFrame={185}
        theme={theme}
        palette={palette}
        dynamicZoom
        chapterLabel={chapterLabel}
      />
      <div
        style={{
          position: "absolute",
          top: 32,
          left: 48,
          fontFamily: "'Noto Sans SC', Inter, sans-serif",
          display: "flex",
          alignItems: "baseline",
          gap: 18,
        }}
      >
        <span
          style={{
            background: accent,
            color: isDark ? "#060B16" : "#FFFFFF",
            fontWeight: 800,
            fontSize: 26,
            padding: "4px 14px",
            borderRadius: 6,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          第 {rank} 名
        </span>
        <span
          style={{
            color: isDark ? "#F8FAFC" : "#161A22",
            fontSize: 56,
            fontWeight: 800,
            letterSpacing: 2,
          }}
        >
          {cityName}
        </span>
        <span
          style={{
            color: isDark ? "rgba(248,250,252,0.62)" : "rgba(22,26,34,0.58)",
            fontSize: 24,
            fontWeight: 500,
          }}
        >
          {province}
        </span>
      </div>
    </AbsoluteFill>
  );
};

import ranking from "../data/ranking.json";

const rankOf = (adcode: string) =>
  (ranking as unknown as Ranking).cities.find((c) => c.adcode === adcode)?.rank ?? 0;

export const Sample_Spread: React.FC<{ data?: Ranking }> = () => (
  <SampleCard
    adcode="440100"
    cityName="广州"
    province="广东省"
    rank={rankOf("440100")}
    theme="dark"
    palette="cyan"
    chapterLabel="02 · 江河与海岸"
  />
);

export const Sample_Spread_Light: React.FC<{ data?: Ranking }> = () => (
  <SampleCard
    adcode="440100"
    cityName="广州"
    province="广东省"
    rank={rankOf("440100")}
    theme="light"
    palette="cyan"
    chapterLabel="02 · 江河与海岸"
  />
);

export const Sample_Spread_Amber: React.FC<{ data?: Ranking }> = () => (
  <SampleCard
    adcode="440100"
    cityName="广州"
    province="广东省"
    rank={rankOf("440100")}
    theme="dark"
    palette="amber"
    chapterLabel="01 · 平原与盆地"
  />
);

export const Sample_Spread_Crimson: React.FC<{ data?: Ranking }> = () => (
  <SampleCard
    adcode="440100"
    cityName="广州"
    province="广东省"
    rank={rankOf("440100")}
    theme="dark"
    palette="crimson"
    chapterLabel="03 · 山谷与高原"
  />
);

export const Sample_Spread_Gold: React.FC<{ data?: Ranking }> = () => (
  <SampleCard
    adcode="440100"
    cityName="广州"
    province="广东省"
    rank={rankOf("440100")}
    theme="dark"
    palette="gold"
    chapterLabel="04 · 全国前十"
  />
);
