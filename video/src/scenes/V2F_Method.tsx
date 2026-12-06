import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import type { Ranking } from "../types";
import { ACCENT, BG } from "../v2/chrome";
import { sec2f, SECTIONS } from "../v2/timing";

/** 第六章 · 方法说明与互动结尾。 */
export const V2F_Method: React.FC<{ data: Ranking }> = ({ data }) => {
  const frame = useCurrentFrame();
  const sec = SECTIONS.V2_F;
  const qAt = sec2f(8.7);
  const cardOp = Math.min(
    interpolate(frame, [6, 24], [0, 1], { extrapolateRight: "clamp" }),
    interpolate(frame, [qAt - 12, qAt], [1, 0], { extrapolateLeft: "clamp" })
  );
  const qOp = interpolate(frame, [qAt + 4, qAt + 22], [0, 1], { extrapolateLeft: "clamp" });

  const left = [
    "Mapbox & OpenStreetMap 路网",
    "高德 / DataV 行政区中心点",
    "Albers 等积投影计算面积",
    "Natural Earth 10m 海岸线裁切",
  ];
  const right = ["不含实时路况", "部分地区 OSM 路网不完整", "三沙位于小海岛，本方法不适用"];

  return (
    <AbsoluteFill
      style={{ background: BG, fontFamily: "'Noto Sans SC', Inter, sans-serif", color: "#F8FAFC" }}
    >
      <AbsoluteFill
        style={{
          opacity: cardOp,
          alignItems: "center",
          justifyContent: "center",
          padding: "0 160px",
        }}
      >
        <div style={{ width: "100%" }}>
          <div style={{ fontSize: 40, fontWeight: 800, letterSpacing: 3, marginBottom: 36 }}>
            方法与数据
          </div>
          <div style={{ display: "flex", gap: 80 }}>
            <div style={{ flex: 1 }}>
              <div style={{ color: ACCENT.cyan, fontSize: 21, letterSpacing: 4, marginBottom: 16 }}>
                数据来源
              </div>
              {left.map((t) => (
                <div
                  key={t}
                  style={{ fontSize: 24, lineHeight: 1.25, color: "rgba(248,250,252,0.85)", marginBottom: 14 }}
                >
                  {t}
                </div>
              ))}
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ color: ACCENT.amber, fontSize: 21, letterSpacing: 4, marginBottom: 16 }}>
                局限
              </div>
              {right.map((t) => (
                <div
                  key={t}
                  style={{ fontSize: 24, lineHeight: 1.25, color: "rgba(248,250,252,0.78)", marginBottom: 14 }}
                >
                  {t}
                </div>
              ))}
            </div>
          </div>
          <div
            style={{
              marginTop: 40,
              paddingTop: 24,
              borderTop: "1px solid rgba(248,250,252,0.14)",
              display: "flex",
              justifyContent: "space-between",
              color: "rgba(248,250,252,0.55)",
              fontSize: 20,
              letterSpacing: 1,
            }}
          >
            <span>驾车 60 分钟 · 全部 {data.cities.length} 城 · 含直辖市，不含港澳台</span>
            <span>github.com/kcccn/amapreachcircle</span>
          </div>
        </div>
      </AbsoluteFill>

      <AbsoluteFill style={{ opacity: qOp, alignItems: "center", justifyContent: "center" }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 76, fontWeight: 800, letterSpacing: 5, lineHeight: 1.3 }}>
            你家的一小时
            <br />
            能开到哪？
          </div>
          <div style={{ color: ACCENT.gold, fontSize: 30, marginTop: 36, letterSpacing: 6 }}>
            评论区告诉我
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
