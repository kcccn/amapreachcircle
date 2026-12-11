import React from "react";
import { random } from "remotion";
import { clamp } from "../ep01/geo";
import { FONT, hitEnv } from "./beat";
import { snap } from "./cam";

export const C = {
  bg: "#05070D",
  white: "#F8FAFC",
  cyan: "#38BDF8",
  red: "#FB3B5C",
  pink: "#FB7185",
  orange: "#FB923C",
  gold: "#FBBF24",
  green: "#4ADE80",
  dim: "rgba(203,213,225,0.7)",
};

const NUM: React.CSSProperties = { fontVariantNumeric: "tabular-nums", fontFeatureSettings: '"tnum"' };

/* ------------------------------------------------------------------ */
/* Slam：大字砸入（缩放急停 + 运动模糊 + RGB 撕裂），可选遮罩擦除出场 */
/* ------------------------------------------------------------------ */
export const Slam: React.FC<{
  f: number;
  at: number;
  out?: number;
  children: React.ReactNode;
  size?: number;
  color?: string;
  glow?: string;
  x?: number;
  y?: number;
  align?: "center" | "left" | "right";
  weight?: number;
  from?: number;
  rgb?: number;
  outMode?: "cut" | "fade" | "drop";
  letter?: number;
  z?: number;
}> = ({
  f,
  at,
  out,
  children,
  size = 140,
  color = C.white,
  glow,
  x = 0,
  y = 0,
  align = "center",
  weight = 900,
  from = 1.7,
  rgb = 14,
  outMode = "fade",
  letter = 0.02,
  z = 50,
}) => {
  const d = f - at;
  if (d < 0) return null;
  if (out != null && f >= out + (outMode === "cut" ? 0 : 8)) return null;
  const pIn = snap(d / 7);
  let op = clamp(d / 2, 0, 1);
  let sc = from + (1 - from) * pIn;
  let ty = 0;
  if (out != null && f >= out) {
    const q = (f - out) / 8;
    if (outMode === "fade") {
      op *= 1 - q;
      sc *= 1 - 0.06 * q;
    } else if (outMode === "drop") {
      op *= 1 - q;
      ty = q * q * 60;
    }
  }
  const blur = (1 - pIn) * 10;
  const split = Math.exp(-d / 4) * rgb;
  const base: React.CSSProperties = {
    position: "absolute",
    whiteSpace: "pre",
    fontFamily: FONT,
    fontWeight: weight,
    fontSize: size,
    letterSpacing: `${letter}em`,
    lineHeight: 1.1,
    ...NUM,
  };
  const anchor: React.CSSProperties =
    align === "center"
      ? { left: "50%", top: "50%", transform: `translate(-50%,-50%)` }
      : align === "left"
        ? { left: 0, top: "50%", transform: `translate(0,-50%)` }
        : { right: 0, top: "50%", transform: `translate(0,-50%)` };
  return (
    <div
      style={{
        position: "absolute",
        left: align === "center" ? 0 : align === "left" ? 96 + x : 0,
        right: align === "right" ? 96 - x : 0,
        top: 0,
        bottom: 0,
        transform: `translate(${align === "center" ? x : 0}px, ${y + ty}px)`,
        pointerEvents: "none",
        zIndex: z,
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: op,
          transform: `scale(${sc})`,
          transformOrigin: align === "center" ? "50% 50%" : align === "left" ? "0% 50%" : "100% 50%",
          filter: blur > 0.3 ? `blur(${blur.toFixed(1)}px)` : undefined,
        }}
      >
        {split > 0.4 && (
          <>
            <div style={{ ...base, ...anchor, color: "#FF2A55", opacity: 0.75, marginLeft: -split, mixBlendMode: "screen" }}>
              {children}
            </div>
            <div style={{ ...base, ...anchor, color: "#22D3EE", opacity: 0.75, marginLeft: split, mixBlendMode: "screen" }}>
              {children}
            </div>
          </>
        )}
        <div
          style={{
            ...base,
            ...anchor,
            color,
            textShadow: `0 0 ${glow ? 40 : 0}px ${glow ?? "transparent"}, 0 10px 40px rgba(0,0,0,0.85)`,
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
};

/* 打字机 */
export const TypeText: React.FC<{
  f: number;
  at: number;
  text: string;
  rate?: number;
  style?: React.CSSProperties;
  out?: number;
}> = ({ f, at, text, rate = 2, style, out }) => {
  if (f < at) return null;
  if (out != null && f >= out + 6) return null;
  const n = Math.min(text.length, Math.floor((f - at) / rate) + 1);
  const op = out != null && f >= out ? 1 - (f - out) / 6 : 1;
  const caret = n < text.length || Math.floor(f / 8) % 2 === 0;
  return (
    <div style={{ fontFamily: FONT, ...style, opacity: op }}>
      {text.slice(0, n)}
      <span style={{ opacity: caret ? 1 : 0, color: C.gold }}>▌</span>
    </div>
  );
};

/* 闪白 / 闪色 */
export const Flash: React.FC<{ f: number; hits: number[]; color?: string; max?: number; decay?: number }> = ({
  f,
  hits,
  color = "#FFFFFF",
  max = 0.85,
  decay = 2.6,
}) => {
  const v = hitEnv(f, hits, decay, 14) * max;
  if (v < 0.01) return null;
  return <div style={{ position: "absolute", inset: 0, background: color, opacity: v, zIndex: 90, pointerEvents: "none" }} />;
};

/* 胶片颗粒 + 暗角 */
export const Grain: React.FC<{ f: number; amount?: number; vignette?: number }> = ({ f, amount = 0.07, vignette = 0.55 }) => (
  <>
    <svg style={{ position: "absolute", inset: 0, width: "100%", height: "100%", zIndex: 95, pointerEvents: "none", opacity: amount, mixBlendMode: "overlay" }}>
      <filter id={`gr${f % 6}`}>
        <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={f % 6} />
        <feColorMatrix type="saturate" values="0" />
      </filter>
      <rect width="100%" height="100%" filter={`url(#gr${f % 6})`} />
    </svg>
    <div
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 94,
        pointerEvents: "none",
        background: `radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0) 55%, rgba(0,0,0,${vignette}) 100%)`,
      }}
    />
  </>
);

export const Letterbox: React.FC<{ amount: number }> = ({ amount }) => {
  const h = 110 * clamp(amount, 0, 1);
  if (h < 1) return null;
  return (
    <>
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: h, background: "#000", zIndex: 93 }} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: h, background: "#000", zIndex: 93 }} />
    </>
  );
};

/* 冲击波环 */
export const Shockwave: React.FC<{ f: number; at: number; x?: number; y?: number; color?: string; len?: number; maxR?: number }> = ({
  f,
  at,
  x = 960,
  y = 540,
  color = "#FFFFFF",
  len = 26,
  maxR = 1500,
}) => {
  const d = f - at;
  if (d < 0 || d > len) return null;
  const t = d / len;
  const r = snap(t) * maxR;
  return (
    <svg style={{ position: "absolute", inset: 0, width: 1920, height: 1080, zIndex: 88, pointerEvents: "none" }}>
      <circle cx={x} cy={y} r={r} fill="none" stroke={color} strokeWidth={60 * (1 - t) + 2} opacity={(1 - t) * 0.8} />
      <circle cx={x} cy={y} r={r * 0.82} fill="none" stroke={color} strokeWidth={8 * (1 - t)} opacity={(1 - t) * 0.5} />
    </svg>
  );
};

/* 速度线 */
export const SpeedLines: React.FC<{ f: number; opacity: number; cx?: number; cy?: number; color?: string }> = ({
  f,
  opacity,
  cx = 960,
  cy = 540,
  color = "#FFFFFF",
}) => {
  if (opacity < 0.01) return null;
  const lines = Array.from({ length: 70 }, (_, i) => {
    const a = random(`a${i}`) * Math.PI * 2;
    const r0 = 420 + random(`r${i}-${Math.floor(f / 2)}`) * 380;
    const len = 160 + random(`l${i}-${Math.floor(f / 2)}`) * 520;
    return { a, r0, len, w: 1 + random(`w${i}`) * 3 };
  });
  return (
    <svg style={{ position: "absolute", inset: 0, width: 1920, height: 1080, zIndex: 86, pointerEvents: "none", opacity }}>
      {lines.map((l, i) => (
        <line
          key={i}
          x1={cx + Math.cos(l.a) * l.r0}
          y1={cy + Math.sin(l.a) * l.r0}
          x2={cx + Math.cos(l.a) * (l.r0 + l.len)}
          y2={cy + Math.sin(l.a) * (l.r0 + l.len)}
          stroke={color}
          strokeWidth={l.w}
          strokeOpacity={0.55}
        />
      ))}
    </svg>
  );
};

/* 章节卡：黑底 + 扫光 + 大字 */
export const ChapterCard: React.FC<{ f: number; at: number; out: number; title: string; sub?: string; color: string; no?: string }> = ({
  f,
  at,
  out,
  title,
  sub,
  color,
  no,
}) => {
  if (f < at || f >= out) return null;
  const d = f - at;
  const scan = clamp(d / 10, 0, 1);
  const exit = clamp((f - (out - 6)) / 6, 0, 1);
  return (
    <div style={{ position: "absolute", inset: 0, background: C.bg, zIndex: 80, opacity: 1 - exit }}>
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 520,
          height: 40,
          width: `${scan * 100}%`,
          background: `linear-gradient(90deg, transparent, ${color})`,
          opacity: 0.35 * (1 - clamp((d - 10) / 12, 0, 1)),
          filter: "blur(12px)",
        }}
      />
      {no && (
        <Slam f={f} at={at} size={44} color={color} y={-150} rgb={0} from={1.2} weight={800} letter={0.3}>
          {no}
        </Slam>
      )}
      <Slam f={f} at={at + 2} size={150} glow={color} rgb={18}>
        {title}
      </Slam>
      {sub && (
        <Slam f={f} at={at + 10} size={46} y={130} color={C.dim} rgb={0} from={1.1} weight={700}>
          {sub}
        </Slam>
      )}
    </div>
  );
};

/* 底部大字幕条（关键句） */
export const Caption: React.FC<{ f: number; at: number; out: number; children: React.ReactNode; size?: number; y?: number }> = ({
  f,
  at,
  out,
  children,
  size = 64,
  y = 860,
}) => {
  if (f < at || f >= out + 6) return null;
  const d = f - at;
  const pin = snap(d / 8);
  const op = f >= out ? 1 - (f - out) / 6 : clamp(d / 3, 0, 1);
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: y,
        textAlign: "center",
        zIndex: 60,
        opacity: op,
        transform: `translateY(${(1 - pin) * 30}px)`,
        fontFamily: FONT,
        fontSize: size,
        fontWeight: 900,
        color: C.white,
        letterSpacing: "0.04em",
        textShadow: "0 0 30px rgba(0,0,0,0.9), 0 6px 24px rgba(0,0,0,0.95)",
      }}
    >
      {children}
    </div>
  );
};

export const numFmt = (n: number) => Math.round(n).toLocaleString("en-US");
export const NUMSTYLE = NUM;
