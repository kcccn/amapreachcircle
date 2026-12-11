import React from "react";
import { clamp, easeOutCubic } from "../ep01/geo";
import { springAt } from "./beats";

const FONT_STACK = "'Noto Sans SC', Inter, sans-serif";

/**
 * 1. 常驻左上角章节面包屑（空间记忆锚点，轻盈不遮挡地图）
 */
export const ChapterRail: React.FC<{
  index: string;
  label: string;
  accent?: string;
  opacity?: number;
}> = ({ index, label, accent = "#38bdf8", opacity = 1 }) => {
  if (opacity <= 0.01) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: 44,
        top: 34,
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "7px 15px",
        borderRadius: 999,
        background: "rgba(8, 13, 26, 0.72)",
        border: "1px solid rgba(148, 163, 184, 0.18)",
        opacity: clamp(opacity, 0, 1),
        fontFamily: FONT_STACK,
        fontVariantNumeric: "tabular-nums",
        pointerEvents: "none",
        zIndex: 28,
      }}
    >
      <span
        style={{
          width: 6,
          height: 6,
          borderRadius: 99,
          background: accent,
          boxShadow: `0 0 10px ${accent}`,
        }}
      />
      <span style={{ fontSize: 12.5, fontWeight: 700, color: accent, letterSpacing: 1.5 }}>{index}</span>
      <span style={{ fontSize: 13.5, fontWeight: 600, color: "#E2E8F0", letterSpacing: 1.8 }}>{label}</span>
    </div>
  );
};

/**
 * 2. 逐词点亮胶囊组（WordStaggerPills）
 * 旁白念到并列关键词时，每个胶囊在精确毫秒弹簧弹亮，前一个自动退暗至 38% 留作上下文记忆。
 */
export type StaggerPillItem = {
  id: string;
  label: string;
  sub?: string;
  atSec: number;
  accent?: string;
};

export const WordStaggerPills: React.FC<{
  items: StaggerPillItem[];
  t: number;
  hideAt: number;
  x?: number;
  y?: number;
  align?: "left" | "center" | "right";
  direction?: "row" | "column";
  defaultAccent?: string;
}> = ({
  items,
  t,
  hideAt,
  x = 960,
  y = 132,
  align = "center",
  direction = "row",
  defaultAccent = "#38bdf8",
}) => {
  const firstAt = items[0]?.atSec ?? 0;
  if (t < firstAt - 0.05 || t > hideAt + 0.4) return null;
  const outA = clamp((hideAt + 0.35 - t) / 0.35, 0, 1);
  if (outA <= 0.01) return null;

  // 当前最新触发的索引为 active
  let activeIdx = -1;
  for (let i = 0; i < items.length; i++) {
    if (t >= items[i].atSec) activeIdx = i;
  }
  const tx = align === "center" ? "-50%" : align === "right" ? "-100%" : "0%";

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${x}px, ${y}px, 0) translateX(${tx})`,
        display: "flex",
        flexDirection: direction,
        gap: 12,
        opacity: outA,
        pointerEvents: "none",
        zIndex: 25,
        fontFamily: FONT_STACK,
        fontVariantNumeric: "tabular-nums",
      }}
    >
      {items.map((item, i) => {
        const sp = springAt(t, item.atSec, { damping: 16, stiffness: 210 });
        if (sp <= 0.01) return null;
        const isActive = i === activeIdx;
        const accent = item.accent ?? defaultAccent;
        return (
          <div
            key={item.id}
            style={{
              padding: "9px 18px",
              borderRadius: 12,
              background: isActive ? "rgba(10, 18, 36, 0.90)" : "rgba(8, 13, 26, 0.62)",
              border: `1px solid ${isActive ? accent : "rgba(148,163,184,0.20)"}`,
              boxShadow: isActive ? `0 10px 30px rgba(0,0,0,0.48), 0 0 18px ${accent}2a` : "none",
              opacity: isActive ? clamp(sp, 0, 1) : clamp(sp, 0, 1) * 0.42,
              transform: `scale(${(0.86 + 0.14 * sp * (isActive ? 1.03 : 0.96)).toFixed(3)}) translateY(${((1 - sp) * 10).toFixed(1)}px)`,
              display: "flex",
              alignItems: "baseline",
              gap: 8,
              whiteSpace: "nowrap",
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: 99,
                background: isActive ? accent : "rgba(148,163,184,0.5)",
                alignSelf: "center",
              }}
            />
            <span style={{ fontSize: 17, fontWeight: isActive ? 700 : 500, color: "#F8FAFC", letterSpacing: 1.2 }}>
              {item.label}
            </span>
            {item.sub && (
              <span style={{ fontSize: 13, fontWeight: 600, color: isActive ? accent : "rgba(148,163,184,0.75)" }}>
                {item.sub}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
};

/**
 * 3. 实时对比柱条卡（CompareBarCard）
 * 任意两个指标（面积 8928 vs 237、距离 11km vs 6km、时间 15m vs 60m）一键弹出弹簧对比条。
 */
export type CompareRow = {
  label: string;
  valueText: string;
  ratio: number; // 0..1 进度条长度比例
  color: string;
  atSec: number;
};

export const CompareBarCard: React.FC<{
  kicker?: string;
  rows: CompareRow[];
  t: number;
  appearAt: number;
  hideAt: number;
  x: number;
  y: number;
  width?: number;
}> = ({ kicker, rows, t, appearAt, hideAt, x, y, width = 340 }) => {
  if (t < appearAt - 0.05 || t > hideAt + 0.45) return null;
  const sp = springAt(t, appearAt, { damping: 18, stiffness: 180 });
  const outA = clamp((hideAt + 0.4 - t) / 0.4, 0, 1);
  const alpha = clamp(sp, 0, 1) * outA;
  if (alpha <= 0.01) return null;

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width,
        transform: `translate3d(${x}px, ${(y + (1 - sp) * 16).toFixed(1)}px, 0) scale(${(0.94 + 0.06 * sp).toFixed(3)})`,
        opacity: alpha,
        padding: "18px 22px",
        borderRadius: 16,
        background: "rgba(8, 13, 26, 0.86)",
        border: "1px solid rgba(148, 163, 184, 0.22)",
        boxShadow: "0 18px 48px rgba(0, 0, 0, 0.52)",
        fontFamily: FONT_STACK,
        fontVariantNumeric: "tabular-nums",
        pointerEvents: "none",
        zIndex: 25,
      }}
    >
      {kicker && (
        <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: 2.2, color: "rgba(148,163,184,0.82)", marginBottom: 14 }}>
          {kicker}
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {rows.map((row) => {
          const rp = easeOutCubic(clamp((t - row.atSec) / 0.75, 0, 1));
          const rowVis = clamp((t - row.atSec + 0.05) / 0.25, 0, 1);
          return (
            <div key={row.label} style={{ opacity: 0.2 + 0.8 * rowVis }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
                <span style={{ fontSize: 14.5, fontWeight: 600, color: "#E2E8F0", letterSpacing: 0.8 }}>{row.label}</span>
                <span style={{ fontSize: 18, fontWeight: 800, color: row.color }}>{row.valueText}</span>
              </div>
              <div style={{ height: 7, borderRadius: 99, background: "rgba(148,163,184,0.16)", overflow: "hidden" }}>
                <div
                  style={{
                    width: `${(clamp(row.ratio, 0.02, 1) * rp * 100).toFixed(1)}%`,
                    height: "100%",
                    borderRadius: 99,
                    background: `linear-gradient(90deg, ${row.color}88, ${row.color})`,
                    boxShadow: `0 0 12px ${row.color}55`,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/**
 * 4. 多阶段空间记忆轨（StepMemoryRail）
 * 常驻 3–4 档进度锚点（如 20m · 35m · 60m 或 深夜 · 早高峰 · 午间 · 晚高峰），
 * 激活项弹簧高亮放大，其余压暗至 30% 保留空间上下文。
 */
export type StepRailItem = {
  id: string;
  title: string;
  sub?: string;
  accent?: string;
};

export const StepMemoryRail: React.FC<{
  items: StepRailItem[];
  activeIdx: number;
  opacity: number;
  x?: number;
  y?: number;
  direction?: "row" | "column";
}> = ({ items, activeIdx, opacity, x = 1520, y = 260, direction = "column" }) => {
  if (opacity <= 0.01) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${x}px, ${y}px, 0)`,
        opacity: clamp(opacity, 0, 1),
        display: "flex",
        flexDirection: direction,
        gap: 10,
        pointerEvents: "none",
        zIndex: 24,
        fontFamily: FONT_STACK,
        fontVariantNumeric: "tabular-nums",
      }}
    >
      {items.map((item, idx) => {
        const isActive = idx === activeIdx;
        const isDone = idx < activeIdx;
        const accent = item.accent ?? "#38bdf8";
        return (
          <div
            key={item.id}
            style={{
              padding: "10px 16px",
              minWidth: direction === "column" ? 168 : 112,
              borderRadius: 12,
              background: isActive ? "rgba(10, 18, 36, 0.90)" : "rgba(8, 13, 26, 0.56)",
              border: `1px solid ${isActive ? accent : "rgba(148,163,184,0.16)"}`,
              boxShadow: isActive ? `0 10px 28px rgba(0,0,0,0.45), 0 0 16px ${accent}28` : "none",
              opacity: isActive ? 1 : isDone ? 0.45 : 0.28,
              transform: `scale(${isActive ? 1.04 : 0.96})`,
              display: "flex",
              alignItems: "center",
              gap: 10,
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: 99,
                background: isActive ? accent : isDone ? "rgba(226,232,240,0.6)" : "rgba(148,163,184,0.35)",
                boxShadow: isActive ? `0 0 10px ${accent}` : "none",
                flexShrink: 0,
              }}
            />
            <div>
              <div style={{ fontSize: 16, fontWeight: isActive ? 800 : 600, color: "#F8FAFC", letterSpacing: 0.6 }}>
                {item.title}
              </div>
              {item.sub && (
                <div style={{ fontSize: 12, color: isActive ? accent : "rgba(148,163,184,0.72)", marginTop: 2 }}>
                  {item.sub}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

/**
 * 5. 动态原理图解弹窗（DiagramModal）
 * 讲解核心概念时压暗底层世界层，中央弹簧浮现极简暗色玻璃原理卡，讲完丝滑收起。
 */
export const IsochroneDiagramModal: React.FC<{
  t: number;
  appearAt: number;
  hideAt: number;
  accent?: string;
}> = ({ t, appearAt, hideAt, accent = "#38bdf8" }) => {
  if (t < appearAt - 0.05 || t > hideAt + 0.45) return null;
  const sp = springAt(t, appearAt, { damping: 18, stiffness: 165 });
  const outA = clamp((hideAt + 0.4 - t) / 0.4, 0, 1);
  const alpha = clamp(sp, 0, 1) * outA;
  if (alpha <= 0.01) return null;

  const elapsed = Math.max(0, t - appearAt);
  const rings = [
    { min: "15 min", r: 34, delay: 0.25 },
    { min: "30 min", r: 64, delay: 0.55 },
    { min: "45 min", r: 94, delay: 0.85 },
    { min: "60 min", r: 122, delay: 1.15 },
  ];

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: `rgba(6, 11, 22, ${(0.52 * alpha).toFixed(3)})`,
        pointerEvents: "none",
        zIndex: 26,
      }}
    >
      <div
        style={{
          width: 660,
          padding: "32px 40px",
          borderRadius: 20,
          background: "rgba(10, 17, 32, 0.92)",
          border: `1px solid ${accent}44`,
          boxShadow: "0 28px 84px rgba(0, 0, 0, 0.72)",
          transform: `scale(${(0.90 + 0.10 * sp).toFixed(3)}) translateY(${((1 - sp) * 20).toFixed(1)}px)`,
          opacity: alpha,
          display: "flex",
          alignItems: "center",
          gap: 38,
          fontFamily: FONT_STACK,
        }}
      >
        {/* 左侧：动态同心波纹等时圈示意图 */}
        <svg width={264} height={264} viewBox="0 0 264 264" style={{ flexShrink: 0 }}>
          {rings.map((rg, idx) => {
            const p = easeOutCubic(clamp((elapsed - rg.delay) / 0.75, 0, 1));
            const isOuter = idx === rings.length - 1;
            return (
              <g key={rg.min} opacity={p}>
                <circle
                  cx={132}
                  cy={132}
                  r={rg.r * p}
                  fill={isOuter ? `${accent}18` : "none"}
                  stroke={accent}
                  strokeOpacity={isOuter ? 0.92 : 0.35 + idx * 0.14}
                  strokeWidth={isOuter ? 2.2 : 1.3}
                  strokeDasharray={isOuter ? undefined : "4 4"}
                />
                {p > 0.7 && (
                  <text
                    x={132 + rg.r * p - 4}
                    y={128}
                    fill={isOuter ? "#F8FAFC" : "rgba(203,213,225,0.72)"}
                    fontSize={10.5}
                    fontWeight={isOuter ? 700 : 500}
                    textAnchor="end"
                    fontFamily="Inter, sans-serif"
                  >
                    {rg.min}
                  </text>
                )}
              </g>
            );
          })}
          <circle cx={132} cy={132} r={5.5} fill="#FFFFFF" />
          <circle cx={132} cy={132} r={11} fill="none" stroke="#FFFFFF" strokeOpacity={0.35} strokeWidth={1.5} />
        </svg>

        {/* 右侧：极简概念定义 */}
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: 3, color: accent, marginBottom: 10 }}>
            ISOCHRONE · 地理概念
          </div>
          <div style={{ fontSize: 40, fontWeight: 800, color: "#F8FAFC", letterSpacing: 6, marginBottom: 14 }}>
            等时圈
          </div>
          <div style={{ width: 52, height: 2, background: accent, borderRadius: 2, marginBottom: 16 }} />
          <div style={{ fontSize: 17, lineHeight: 1.65, color: "rgba(226, 232, 240, 0.88)", letterSpacing: 1 }}>
            从同一原点出发，在限定时间内所能抵达的所有空间集合——用时间画出的城市边界。
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * 6. 弹性指标 + 实时比例条（MetricTicker）
 * 用于 24h 呼吸等动态变化阶段，让观众时刻有清晰的状态锚点与量化反馈。
 */
export const MetricTicker: React.FC<{
  badge: string;
  valueText: string;
  ratio: number; // 0..1
  ratioLabel: string;
  color: string;
  opacity: number;
  x?: number;
  y?: number;
}> = ({ badge, valueText, ratio, ratioLabel, color, opacity, x = 1520, y = 52 }) => {
  if (opacity <= 0.01) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: 310,
        transform: `translate3d(${x}px, ${y}px, 0)`,
        opacity: clamp(opacity, 0, 1),
        padding: "14px 18px",
        borderRadius: 14,
        background: "rgba(8, 13, 26, 0.78)",
        border: `1px solid ${color}44`,
        fontFamily: FONT_STACK,
        fontVariantNumeric: "tabular-nums",
        pointerEvents: "none",
        zIndex: 24,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <span
          style={{
            padding: "2px 9px",
            borderRadius: 999,
            background: `${color}22`,
            color,
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: 1,
          }}
        >
          {badge}
        </span>
        <span style={{ fontSize: 13, color: "rgba(203,213,225,0.76)", fontWeight: 600 }}>{ratioLabel}</span>
      </div>
      <div style={{ fontSize: 28, fontWeight: 800, color: "#F8FAFC", letterSpacing: -0.4, marginBottom: 8 }}>
        {valueText}
      </div>
      <div style={{ height: 5, borderRadius: 99, background: "rgba(148,163,184,0.18)", overflow: "hidden" }}>
        <div
          style={{
            width: `${(clamp(ratio, 0.02, 1) * 100).toFixed(1)}%`,
            height: "100%",
            borderRadius: 99,
            background: color,
            boxShadow: `0 0 10px ${color}66`,
          }}
        />
      </div>
    </div>
  );
};

/**
 * 7. 电影感意象微卡列表（EditorialTagCard）
 * 用于“一个人的北京”等人文举例：逐条弹簧轻浮，当前项高亮、前一项柔暗保留。
 */
export type VignetteItem = {
  id: string;
  tag: string;
  title: string;
  atSec: number;
  accent?: string;
};

export const EditorialVignetteStack: React.FC<{
  items: VignetteItem[];
  t: number;
  hideAt: number;
  x?: number;
  y?: number;
}> = ({ items, t, hideAt, x = 56, y = 260 }) => {
  const firstAt = items[0]?.atSec ?? 0;
  if (t < firstAt - 0.05 || t > hideAt + 0.5) return null;
  const outA = clamp((hideAt + 0.45 - t) / 0.45, 0, 1);
  if (outA <= 0.01) return null;

  let activeIdx = -1;
  for (let i = 0; i < items.length; i++) {
    if (t >= items[i].atSec) activeIdx = i;
  }

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${x}px, ${y}px, 0)`,
        display: "flex",
        flexDirection: "column",
        gap: 14,
        opacity: outA,
        pointerEvents: "none",
        zIndex: 24,
        fontFamily: FONT_STACK,
      }}
    >
      {items.map((item, i) => {
        const sp = springAt(t, item.atSec, { damping: 18, stiffness: 170 });
        if (sp <= 0.01) return null;
        const isActive = i === activeIdx;
        const accent = item.accent ?? "#38bdf8";
        return (
          <div
            key={item.id}
            style={{
              width: 280,
              padding: "14px 18px",
              borderRadius: 14,
              background: isActive ? "rgba(10, 18, 36, 0.86)" : "rgba(8, 13, 26, 0.52)",
              borderLeft: `3px solid ${isActive ? accent : "rgba(148,163,184,0.3)"}`,
              borderTop: "1px solid rgba(148,163,184,0.14)",
              borderRight: "1px solid rgba(148,163,184,0.14)",
              borderBottom: "1px solid rgba(148,163,184,0.14)",
              opacity: isActive ? clamp(sp, 0, 1) : clamp(sp, 0, 1) * 0.42,
              transform: `translateX(${((1 - sp) * -18).toFixed(1)}px) scale(${isActive ? 1.02 : 0.96})`,
            }}
          >
            <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: 2, color: isActive ? accent : "rgba(148,163,184,0.7)", marginBottom: 4 }}>
              {item.tag}
            </div>
            <div style={{ fontSize: 17, fontWeight: 700, color: "#F8FAFC", letterSpacing: 0.8 }}>
              {item.title}
            </div>
          </div>
        );
      })}
    </div>
  );
};
