import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import type { Ranking } from "../types";
import { SpreadingIsochrone } from "../components/SpreadingIsochrone";
import { TopBottomVignette } from "../components/V2Chrome";
import { ACCENT, BG } from "../v2/chrome";
import { sec2f, SECTIONS } from "../v2/timing";

/** 第二章 · 口径：成都缓蔓延作背景，三条规则标签依次淡入。 */
export const V2B_Caliber: React.FC<{ data: Ranking }> = ({ data }) => {
  const frame = useCurrentFrame();
  const sec = SECTIONS.V2_B;
  const n = data.cities.length;

  const pills = [
    { label: `全部 ${n} 城`, sub: "含直辖市 · 不含港澳台", at: sec2f(sec.lines[0].rel_start) },
    { label: "起点：城市中心", sub: "统一口径 · 不做分城校准", at: sec2f(sec.lines[1].rel_start) },
    { label: "驾车 60 分钟", sub: "不含实时路况", at: sec2f(sec.lines[2].rel_start) },
  ];
  const bannerAt = sec2f(sec.lines[2].rel_start + sec.lines[2].duration * 0.55);

  return (
    <AbsoluteFill style={{ background: BG, fontFamily: "'Noto Sans SC', Inter, sans-serif" }}>
      <SpreadingIsochrone
        adcode="510100"
        width={1920}
        height={1080}
        startFrame={12}
        endFrame={sec.frames - sec2f(3)}
        dynamicZoom
        palette="amber"
        showHud={false}
        chapterLabel="规则说明"
      />
      <TopBottomVignette />

      <div style={{ position: "absolute", top: 34, left: 48, color: "#FFFFFF" }}>
        <div style={{ fontSize: 52, fontWeight: 800 }}>规则很简单</div>
        <div style={{ color: "rgba(248,250,252,0.7)", fontSize: 24, marginTop: 8 }}>
          示例：成都市 0→60 分钟等时圈
        </div>
      </div>

      <div
        style={{
          position: "absolute",
          bottom: 300,
          left: "50%",
          transform: "translateX(-50%)",
          display: "flex",
          gap: 22,
        }}
      >
        {pills.map((p) => {
          const op = interpolate(frame, [p.at, p.at + 18], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });
          const y = interpolate(frame, [p.at, p.at + 18], [16, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });
          return (
            <div
              key={p.label}
              style={{
                opacity: op,
                transform: `translateY(${y}px)`,
                background: "rgba(12, 18, 28, 0.72)",
                backdropFilter: "blur(8px)",
                border: `1px solid ${ACCENT.amber}55`,
                borderRadius: 14,
                padding: "14px 26px",
                minWidth: 300,
                boxShadow: "0 12px 32px rgba(0,0,0,0.4)",
              }}
            >
              <div style={{ color: ACCENT.amber, fontSize: 27, fontWeight: 800 }}>{p.label}</div>
              <div style={{ color: "rgba(248,250,252,0.75)", fontSize: 19, marginTop: 6 }}>{p.sub}</div>
            </div>
          );
        })}
      </div>

      <div
        style={{
          position: "absolute",
          bottom: 210,
          left: "50%",
          transform: "translateX(-50%)",
          opacity: interpolate(frame, [bannerAt, bannerAt + 16], [0, 1], { extrapolateRight: "clamp" }),
          color: "#FFFFFF",
          fontSize: 30,
          fontWeight: 700,
          background: "rgba(10,14,22,0.82)",
          padding: "10px 30px",
          borderRadius: 12,
          border: "1px solid rgba(248,250,252,0.2)",
        }}
      >
        这不是交通好坏的排名，只比谁的圈更大
      </div>
    </AbsoluteFill>
  );
};
