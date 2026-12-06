import React from "react";
import type { SubtitleSegment } from "./timeline";
import { clamp, easeOutCubic } from "./geo";

export const DocSubtitle: React.FC<{
  segments: SubtitleSegment[];
  globalSec: number;
  bottom?: number;
  size?: number;
}> = ({ segments, globalSec, bottom = 116, size = 31 }) => {
  let active: SubtitleSegment | null = null;
  for (const s of segments) {
    if (globalSec >= s.startSec - 0.05 && globalSec <= s.endSec + 0.24) {
      active = s;
      break;
    }
  }
  if (!active) return null;
  const fadeIn = clamp((globalSec - (active.startSec - 0.05)) / 0.14, 0, 1);
  const fadeOut = clamp((active.endSec + 0.24 - globalSec) / 0.22, 0, 1);
  const alpha = Math.min(fadeIn, fadeOut);
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom,
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
        opacity: alpha,
        zIndex: 30,
      }}
    >
      <div
        style={{
          maxWidth: 1460,
          padding: "4px 24px",
          fontSize: size,
          lineHeight: 1.44,
          fontWeight: 500,
          letterSpacing: 2.2,
          color: "#F8FAFC",
          textAlign: "center",
          fontFamily: "'Noto Sans SC', sans-serif",
          textShadow:
            "0 2px 8px rgba(0,0,0,0.96), 0 0 22px rgba(6,11,22,0.92), 0 0 42px rgba(6,11,22,0.7)",
        }}
      >
        {active.text}
      </div>
    </div>
  );
};

/** 极简时间拨盘过渡条（用于 03:00 -> 17:00 等跨时段视觉引导，消除突变感） */
export const TimeShiftBanner: React.FC<{
  fromLabel: string;
  toLabel: string;
  progress: number; // 0..1 滑动进度
  opacity: number;
  accent?: string;
}> = ({ fromLabel, toLabel, progress, opacity, accent = "#f86874" }) => {
  if (opacity <= 0.01) return null;
  const p = clamp(progress, 0, 1);
  return (
    <div
      style={{
        position: "absolute",
        left: "50%",
        top: 64,
        transform: `translateX(-50%) translateY(${(1 - opacity) * 8}px)`,
        opacity,
        display: "flex",
        alignItems: "center",
        gap: 18,
        pointerEvents: "none",
        zIndex: 26,
        fontFamily: "Inter, 'Noto Sans SC', sans-serif",
        fontVariantNumeric: "tabular-nums",
      }}
    >
      <span style={{ fontSize: 22, fontWeight: 700, color: "#38bdf8", opacity: 1 - p * 0.45, letterSpacing: 1.5 }}>
        {fromLabel}
      </span>
      <div style={{ position: "relative", width: 140, height: 2, background: "rgba(248,250,252,0.22)", borderRadius: 2 }}>
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            height: "100%",
            width: `${p * 100}%`,
            background: `linear-gradient(90deg, #38bdf8, ${accent})`,
            borderRadius: 2,
          }}
        />
        <div
          style={{
            position: "absolute",
            left: `${p * 100}%`,
            top: "50%",
            width: 8,
            height: 8,
            borderRadius: 99,
            background: "#FFFFFF",
            boxShadow: `0 0 12px ${accent}`,
            transform: "translate(-50%, -50%)",
          }}
        />
      </div>
      <span style={{ fontSize: 22, fontWeight: 800, color: accent, opacity: 0.45 + p * 0.55, letterSpacing: 1.5 }}>
        {toLabel}
      </span>
    </div>
  );
};

export const ConceptTag: React.FC<{
  title: string;
  sub?: string;
  opacity: number;
  accent?: string;
  top?: number;
}> = ({ title, sub, opacity, accent = "#38bdf8", top = 128 }) => {
  if (opacity <= 0.01) return null;
  const e = easeOutCubic(clamp(opacity, 0, 1));
  return (
    <div
      style={{
        position: "absolute",
        left: "50%",
        top,
        opacity: e,
        transform: `translate3d(-50%, ${((1 - e) * 14).toFixed(2)}px, 0)`,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        textAlign: "center",
        padding: "18px 48px",
        background: "radial-gradient(ellipse at center, rgba(6,11,22,0.72) 0%, rgba(6,11,22,0.34) 55%, rgba(6,11,22,0) 80%)",
        pointerEvents: "none",
        zIndex: 25,
      }}
    >
      <div
        style={{
          fontSize: 48,
          fontWeight: 800,
          color: "#F8FAFC",
          letterSpacing: 12,
          paddingLeft: 12,
          fontFamily: "'Noto Sans SC', sans-serif",
          textShadow: `0 4px 24px rgba(6,11,22,0.98), 0 0 32px ${accent}55`,
        }}
      >
        {title}
      </div>
      <div
        style={{
          width: 44 + 48 * e,
          height: 2,
          borderRadius: 2,
          background: `linear-gradient(90deg, transparent, ${accent}, transparent)`,
          marginTop: 12,
          marginBottom: sub ? 10 : 0,
        }}
      />
      {sub && (
        <div
          style={{
            fontSize: 18,
            fontWeight: 500,
            color: "rgba(226,232,240,0.88)",
            letterSpacing: 4.5,
            paddingLeft: 4.5,
            fontFamily: "'Noto Sans SC', sans-serif",
            textShadow: "0 2px 14px rgba(6,11,22,0.98)",
          }}
        >
          {sub}
        </div>
      )}
    </div>
  );
};

/** 电影级大号视觉焦点数据排印（紧贴地图焦点，无卡片框、无按钮感，随讲随现、说完即收） */
export const FocalStat: React.FC<{
  value: string;
  unit?: string;
  label?: string;
  sub?: string;
  x: number;
  y: number;
  align?: "left" | "center" | "right";
  color?: string;
  progress: number;
}> = ({ value, unit, label, sub, x, y, align = "left", color = "#38bdf8", progress }) => {
  const p = clamp(progress, 0, 1);
  if (p <= 0.01) return null;
  const e = easeOutCubic(p);
  const tx = align === "center" ? "-50%" : align === "right" ? "-100%" : "0%";
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${x}px, ${(y + (1 - e) * 14).toFixed(2)}px, 0) translateX(${tx})`,
        opacity: e,
        textAlign: align,
        pointerEvents: "none",
        zIndex: 24,
        fontFamily: "Inter, 'Noto Sans SC', sans-serif",
        fontVariantNumeric: "tabular-nums",
      }}
    >
      {label && (
        <div
          style={{
            fontSize: 16,
            fontWeight: 500,
            letterSpacing: 2.8,
            color: "rgba(226, 232, 240, 0.78)",
            marginBottom: 4,
            textShadow: "0 2px 12px rgba(6,11,22,0.95)",
          }}
        >
          {label}
        </div>
      )}
      <div
        style={{
          fontSize: 82,
          fontWeight: 800,
          lineHeight: 0.95,
          letterSpacing: -1.5,
          color,
          textShadow: `0 6px 28px rgba(6,11,22,0.95), 0 0 36px ${color}44`,
        }}
      >
        {value}
        {unit && (
          <span style={{ fontSize: 28, fontWeight: 500, marginLeft: 10, color: "rgba(248,250,252,0.85)" }}>
            {unit}
          </span>
        )}
      </div>
      {sub && (
        <div
          style={{
            marginTop: 10,
            fontSize: 22,
            fontWeight: 600,
            letterSpacing: 2.2,
            color: "#F8FAFC",
            textShadow: "0 2px 14px rgba(6,11,22,0.95)",
          }}
        >
          {sub}
        </div>
      )}
    </div>
  );
};

/** 极简纯文字电影时间浮印（无框无按钮，随旁白节拍浮现与退场） */
export const CinemaClock: React.FC<{
  timeText: string;
  sub?: string;
  color?: string;
  top?: number;
  size?: number;
  opacity: number;
}> = ({ timeText, sub, color = "#38bdf8", top = 66, size = 56, opacity }) => {
  if (opacity <= 0.01) return null;
  const e = easeOutCubic(clamp(opacity, 0, 1));
  return (
    <div
      style={{
        position: "absolute",
        left: "50%",
        top,
        transform: `translate3d(-50%, ${((1 - e) * 10).toFixed(2)}px, 0)`,
        opacity: e,
        textAlign: "center",
        pointerEvents: "none",
        zIndex: 24,
        fontFamily: "Inter, 'Noto Sans SC', sans-serif",
        fontVariantNumeric: "tabular-nums",
      }}
    >
      <div
        style={{
          fontSize: size,
          fontWeight: 800,
          letterSpacing: 3,
          color,
          lineHeight: 1,
          textShadow: `0 4px 24px rgba(6,11,22,0.95), 0 0 30px ${color}33`,
        }}
      >
        {timeText}
      </div>
      {sub && (
        <div
          style={{
            marginTop: 8,
            fontSize: 16,
            letterSpacing: 3.6,
            color: "rgba(226, 232, 240, 0.72)",
            textShadow: "0 2px 12px rgba(6,11,22,0.95)",
          }}
        >
          {sub}
        </div>
      )}
    </div>
  );
};

export const TitleOverlay: React.FC<{
  title: string;
  sub?: string;
  progress: number;
  top?: number;
}> = ({ title, sub, progress, top = 165 }) => {
  const p = clamp(progress, 0, 1);
  if (p <= 0.01) return null;
  const e = easeOutCubic(p);
  return (
    <>
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 360,
          background: `linear-gradient(180deg, rgba(6,11,22,${(0.76 * e).toFixed(2)}) 0%, rgba(6,11,22,0) 100%)`,
          pointerEvents: "none",
          zIndex: 24,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top,
          textAlign: "center",
          opacity: e,
          transform: `translate3d(0, ${((1 - e) * 14).toFixed(2)}px, 0)`,
          pointerEvents: "none",
          zIndex: 25,
        }}
      >
        <div
          style={{
            fontSize: 54,
            fontWeight: 800,
            letterSpacing: 5,
            color: "#F8FAFC",
            fontFamily: "'Noto Sans SC', sans-serif",
            textShadow: "0 6px 32px rgba(6,11,22,0.96)",
          }}
        >
          {title}
        </div>
        {sub && (
          <div
            style={{
              marginTop: 14,
              fontSize: 20,
              letterSpacing: 3.2,
              color: "rgba(226,232,240,0.74)",
              fontFamily: "'Noto Sans SC', Inter, sans-serif",
              textShadow: "0 2px 16px rgba(6,11,22,0.95)",
            }}
          >
            {sub}
          </div>
        )}
      </div>
    </>
  );
};

/** 38 格纯图形视觉对比矩阵（37 颗微光青蓝 + 1 颗高亮珊瑚红，0.3 秒直击“缩小 38 倍”） */
export const RatioMatrix38: React.FC<{
  total?: number;
  x: number;
  y: number;
  progress: number; // 0..1 整体入场/退场透明度
  reveal: number; // 0..1 逐格如多米诺展开进度
}> = ({ total = 38, x, y, progress, reveal }) => {
  const p = clamp(progress, 0, 1);
  if (p <= 0.01) return null;
  const cols = 8;
  const cell = 18;
  const gap = 7;
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${x}px, ${(y + (1 - p) * 10).toFixed(2)}px, 0)`,
        opacity: p,
        pointerEvents: "none",
        zIndex: 24,
        fontFamily: "Inter, 'Noto Sans SC', sans-serif",
        fontVariantNumeric: "tabular-nums",
      }}
    >
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${cols}, ${cell}px)`,
          gap,
        }}
      >
        {Array.from({ length: total }, (_, i) => {
          const isOne = i === 0;
          const cellP = easeOutCubic(clamp((reveal * total - i * 0.65) / 4.5, 0, 1));
          return (
            <div
              key={i}
              style={{
                width: cell,
                height: cell,
                borderRadius: 3,
                transform: `scale(${(0.4 + 0.6 * cellP).toFixed(3)})`,
                opacity: cellP * (isOne ? 1 : 0.72),
                background: isOne ? "#f86874" : "rgba(56, 189, 248, 0.32)",
                border: isOne ? "1px solid #FFE4E6" : "1px solid rgba(125, 211, 252, 0.58)",
                boxShadow: isOne ? "0 0 14px rgba(248, 104, 116, 0.9)" : "0 0 6px rgba(56, 189, 248, 0.25)",
              }}
            />
          );
        })}
      </div>
      <div
        style={{
          marginTop: 14,
          display: "flex",
          alignItems: "baseline",
          gap: 10,
          textShadow: "0 2px 14px rgba(6,11,22,0.95)",
        }}
      >
        <span style={{ fontSize: 34, fontWeight: 800, color: "#f86874", letterSpacing: 1 }}>1</span>
        <span style={{ fontSize: 22, fontWeight: 500, color: "rgba(226,232,240,0.58)" }}>/</span>
        <span style={{ fontSize: 30, fontWeight: 700, color: "#38bdf8", letterSpacing: 1 }}>{total}</span>
      </div>
    </div>
  );
};

/** 静默数据与版权注脚卡（极简半透明底角小字，严禁复刻任何商业报告封面或 Logo） */
export const SilentCreditFooter: React.FC<{
  opacity: number;
  bottom?: number;
}> = ({ opacity, bottom = 22 }) => {
  if (opacity <= 0.01) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom,
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
        opacity,
        zIndex: 28,
      }}
    >
      <div
        style={{
          padding: "5px 18px",
          borderRadius: 4,
          background: "rgba(6, 11, 22, 0.58)",
          border: "1px solid rgba(148, 163, 184, 0.14)",
          color: "rgba(203, 213, 225, 0.62)",
          fontSize: 13,
          letterSpacing: 1.0,
          fontFamily: "'Noto Sans SC', Inter, sans-serif",
          whiteSpace: "nowrap",
        }}
      >
        数据与建模：基于 © OpenStreetMap contributors 与北京分时拥堵规律推演 · 典型工作日实测行程时间平均偏差 12.5%
      </div>
    </div>
  );
};
