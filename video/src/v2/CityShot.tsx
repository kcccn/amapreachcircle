import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import type { City } from "../types";
import { SpreadingIsochrone, type MapPalette } from "../components/SpreadingIsochrone";
import { TopBottomVignette } from "../components/V2Chrome";
import { ACCENT, BG, CityHeading } from "./chrome";
import { spreadFrames, type Slot } from "./timing";

/** 单城全屏镜头：0→60 分钟真实蔓延 + 60 分钟定格停留，镜头淡入淡出切换。 */
export const CityShot: React.FC<{
  city: City;
  slot: Slot;
  palette: MapPalette;
  chapterLabel?: string;
  /** 指定物理比例尺（m/px）时锁定同一比例尺；否则用 2.55×→1.0× 动态拉远 */
  scaleMpp?: number;
  subtitle?: string;
  hud?: boolean;
  hiddenName?: boolean;
  rankText?: string;
  showName?: boolean;
  accent?: string;
  children?: React.ReactNode;
}> = ({
  city,
  slot,
  palette,
  chapterLabel,
  scaleMpp,
  subtitle,
  hud = true,
  hiddenName,
  rankText,
  showName = true,
  accent = ACCENT[palette],
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const spread = spreadFrames(slot.frames);
  const fadeIn = Math.min(8, Math.floor(slot.frames / 4));
  const fadeOut = Math.min(8, Math.floor(slot.frames / 4));
  const op =
    Math.min(
      interpolate(frame, [0, fadeIn], [0, 1], { extrapolateRight: "clamp" }),
      interpolate(frame, [slot.frames - fadeOut, slot.frames - 1], [1, 0], { extrapolateLeft: "clamp" })
    ) * 1;

  return (
    <AbsoluteFill style={{ background: BG, opacity: op }}>
      <SpreadingIsochrone
        adcode={city.adcode}
        width={1920}
        height={1080}
        startFrame={fadeIn}
        endFrame={fadeIn + spread}
        dynamicZoom={scaleMpp == null}
        displayMetersPerPixel={scaleMpp}
        palette={palette}
        showHud={hud}
        chapterLabel={chapterLabel}
      />
      <TopBottomVignette />
      {showName && (
        <CityHeading
          city={city}
          rankText={rankText}
          hidden={hiddenName}
          subtitle={subtitle}
          accent={accent}
        />
      )}
      {children}
    </AbsoluteFill>
  );
};

/** 章节开场的 60 分钟最终态剪影快闪（无 HUD、无城名）。 */
export const SilhouetteTeaser: React.FC<{
  city: City;
  slot: Slot;
  palette: MapPalette;
}> = ({ city, slot, palette }) => {
  const frame = useCurrentFrame();
  const fin = Math.min(6, Math.floor(slot.frames / 3));
  const fout = Math.min(6, Math.floor(slot.frames / 3));
  const op = Math.min(
    interpolate(frame, [0, fin], [0, 1], { extrapolateRight: "clamp" }),
    interpolate(frame, [slot.frames - fout, slot.frames - 1], [1, 0], { extrapolateLeft: "clamp" })
  );
  return (
    <AbsoluteFill style={{ background: BG, opacity: op }}>
      <SpreadingIsochrone
        adcode={city.adcode}
        width={1920}
        height={1080}
        startFrame={0}
        endFrame={1}
        minutes={60}
        palette={palette}
        showHud={false}
      />
      <div
        style={{
          position: "absolute",
          bottom: 150,
          left: 48,
          color: "rgba(248,250,252,0.55)",
          fontSize: 20,
          letterSpacing: 3,
          fontFamily: "'Noto Sans SC', Inter, sans-serif",
        }}
      >
        60 分钟 · 最终覆盖
      </div>
    </AbsoluteFill>
  );
};
