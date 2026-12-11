import React from "react";
import { clamp } from "../ep01/geo";
import { FONT } from "../cw4/beat";
import { snap } from "../cw4/cam";
import { NUMSTYLE, numFmt } from "../cw4/fx";

/**
 * 仿 toy「城市可达圈」界面（web/index.html 的 1080p 放大版）。
 * 顶部左：起点胶囊；顶部右：面积 KPI；底部 dock：开多久滑块 + 出发时刻滑块。
 * 配色与 toy 一致：平峰 accent #38bdf8，高峰 #fb7185。
 */
export const TOY = {
  bg: "#060b16",
  glass: "rgba(8,13,26,0.78)",
  text: "#f8fafc",
  muted: "rgba(203,213,225,0.64)",
  cyan: "#38bdf8",
  rush: "#fb7185",
};

export const isRush = (h: number) => (h >= 6.5 && h < 10) || (h >= 16 && h < 20);
export const accentFor = (h: number) => (isRush(h) ? TOY.rush : TOY.cyan);
export const hhmm = (h: number) => {
  const hh = Math.floor(h + 1e-6) % 24;
  return `${String(hh).padStart(2, "0")}:00`;
};
export const periodName = (h: number) =>
  h < 5 ? "凌晨" : h < 6.5 ? "清晨" : h < 10 ? "早高峰" : h < 16 ? "午后平峰" : h < 20 ? "晚高峰" : "晚间";

const glass: React.CSSProperties = {
  background: TOY.glass,
  backdropFilter: "blur(22px)",
  boxShadow: "0 12px 36px rgba(0,0,0,0.42)",
  fontFamily: FONT,
  color: TOY.text,
};

/** 顶栏：左起点胶囊 + 右 KPI。enter 0..1 控制入场 */
export const ToyTopBar: React.FC<{
  origin: string;
  hour: number;
  dur: number;
  area: number | null;
  enter?: number;
  kpiPulse?: number;
  scale?: number;
}> = ({ origin, hour, dur, area, enter = 1, kpiPulse = 0, scale = 1 }) => {
  const acc = accentFor(hour);
  const e = snap(enter);
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 140, zIndex: 66, opacity: e, transform: `translateY(${(1 - e) * -40}px) scale(${scale})`, transformOrigin: "50% 0%" }}>
      <div style={{ ...glass, position: "absolute", left: 48, top: 40, height: 84, padding: "0 34px", borderRadius: 999, display: "flex", alignItems: "center", gap: 16, fontSize: 36, fontWeight: 900, whiteSpace: "nowrap" }}>
        <span>北京</span>
        <span style={{ color: "rgba(148,163,184,0.5)", fontWeight: 400 }}>·</span>
        <span>{origin}</span>
        <span style={{ color: "rgba(148,163,184,0.5)", fontWeight: 400 }}>·</span>
        <span style={{ color: acc }}>{periodName(hour)}</span>
        <span style={{ ...NUMSTYLE, color: acc }}>{hhmm(hour)}</span>
        <span style={{ color: TOY.muted, fontSize: 30 }}>出发</span>
        <span style={{ color: "rgba(148,163,184,0.5)", fontWeight: 400 }}>·</span>
        <span style={{ ...NUMSTYLE }}>{Math.round(dur)} 分钟</span>
      </div>
      {area != null && (
        <div style={{ ...glass, position: "absolute", right: 48, top: 40, height: 84, padding: "0 34px", borderRadius: 999, display: "flex", alignItems: "baseline", gap: 10, whiteSpace: "nowrap", transform: `scale(${1 + kpiPulse * 0.18})`, transformOrigin: "100% 50%" }}>
          <span style={{ fontSize: 28, color: TOY.muted, fontWeight: 700, alignSelf: "center" }}>可达</span>
          <span style={{ ...NUMSTYLE, fontSize: 52, fontWeight: 900, alignSelf: "center", color: kpiPulse > 0.3 ? acc : TOY.text }}>{numFmt(area)}</span>
          <span style={{ fontSize: 28, color: TOY.muted, fontWeight: 700, alignSelf: "center" }}>km²</span>
        </div>
      )}
    </div>
  );
};

/** 底部 dock：开多久 + 出发时刻。show* 控制哪一行可见，hl* 高亮正在操作的那一行 */
export const ToyDock: React.FC<{
  hour: number;
  dur: number;
  showDur?: number;
  showTime?: number;
  hlDur?: number;
  hlTime?: number;
  width?: number;
  bottom?: number;
}> = ({ hour, dur, showDur = 1, showTime = 1, hlDur = 0, hlTime = 0, width = 1240, bottom = 56 }) => {
  const acc = accentFor(hour);
  const vis = Math.max(showDur, showTime);
  if (vis <= 0.001) return null;
  const durP = clamp((dur - 5) / 55, 0, 1);
  const timeP = clamp(hour / 24, 0, 1);
  const knob = (p: number, hl: number) => (
    <div
      style={{
        position: "absolute",
        left: `${p * 100}%`,
        top: "50%",
        width: 40,
        height: 40,
        marginLeft: -20,
        marginTop: -20,
        borderRadius: 20,
        background: "#fff",
        boxShadow: `0 0 0 ${6 + hl * 10}px ${acc}55, 0 4px 14px rgba(0,0,0,0.5)`,
        transform: `scale(${1 + hl * 0.25})`,
      }}
    />
  );
  return (
    <div
      style={{
        ...glass,
        position: "absolute",
        left: "50%",
        bottom,
        width,
        marginLeft: -width / 2,
        padding: "22px 40px 20px",
        borderRadius: 40,
        zIndex: 66,
        opacity: snap(vis),
        transform: `translateY(${(1 - snap(vis)) * 60}px)`,
      }}
    >
      {showDur > 0.001 && (
        <div style={{ display: "flex", alignItems: "center", gap: 26, height: 64, opacity: showDur, padding: "0 20px", borderRadius: 22, background: hlDur > 0 ? `rgba(255,255,255,${0.04 + hlDur * 0.06})` : "rgba(255,255,255,0.045)" }}>
          <span style={{ fontSize: 30, color: TOY.muted, fontWeight: 700, whiteSpace: "nowrap" }}>
            开多久
            <strong style={{ ...NUMSTYLE, display: "inline-block", width: "4.4em", textAlign: "right", color: acc, fontSize: 38, fontWeight: 900 }}>{Math.round(dur)} 分钟</strong>
          </span>
          <div style={{ position: "relative", flex: 1, height: 64 }}>
            <div style={{ position: "absolute", left: 0, right: 0, top: "50%", height: 10, marginTop: -5, borderRadius: 99, background: "rgba(148,163,184,0.25)" }}>
              <div style={{ width: `${durP * 100}%`, height: "100%", borderRadius: 99, background: `linear-gradient(90deg, ${acc}66, ${acc})` }} />
            </div>
            {knob(durP, hlDur)}
          </div>
        </div>
      )}
      {showTime > 0.001 && (
        <div style={{ marginTop: showDur > 0.001 ? 14 : 0, opacity: showTime, padding: "6px 20px 0", borderRadius: 22, background: hlTime > 0 ? `rgba(255,255,255,${0.04 + hlTime * 0.06})` : undefined }}>
          <div style={{ display: "flex", alignItems: "center", gap: 26, height: 60 }}>
            <span style={{ ...NUMSTYLE, fontSize: 38, fontWeight: 900, color: acc, whiteSpace: "nowrap", width: "5.6em" }}>
              {hhmm(hour)} <span style={{ fontSize: 30, color: TOY.muted, fontWeight: 700 }}>出发</span>
            </span>
            <div style={{ position: "relative", flex: 1, height: 60 }}>
              {/* 早晚高峰色带 */}
              <div style={{ position: "absolute", left: 0, right: 0, top: "50%", height: 10, marginTop: -5, borderRadius: 99, background: "rgba(148,163,184,0.25)", overflow: "hidden" }}>
                <div style={{ position: "absolute", left: `${(6.5 / 24) * 100}%`, width: `${(3.5 / 24) * 100}%`, top: 0, bottom: 0, background: `${TOY.rush}88` }} />
                <div style={{ position: "absolute", left: `${(16 / 24) * 100}%`, width: `${(4 / 24) * 100}%`, top: 0, bottom: 0, background: `${TOY.rush}88` }} />
              </div>
              {knob(timeP, hlTime)}
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", marginLeft: "calc(5.6em * 38 / 26 + 26px)", fontSize: 24, color: TOY.muted, fontWeight: 700 }}>
            {["0:00", "6:00", "12:00", "18:00", "24:00"].map((t) => (
              <span key={t} style={NUMSTYLE}>
                {t}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

/** 关卡卡片：toy 教程的「第 N 关 · xxx」 */
export const LevelCard: React.FC<{ f: number; at: number; out: number; no: string; title: string; sub?: string; color?: string }> = ({
  f,
  at,
  out,
  no,
  title,
  sub,
  color = TOY.cyan,
}) => {
  if (f < at || f >= out) return null;
  const d = f - at;
  const k = snap(d / 8);
  const exit = clamp((f - (out - 5)) / 5, 0, 1);
  const wipe = clamp(d / 6, 0, 1);
  return (
    <div style={{ position: "absolute", inset: 0, zIndex: 80, background: TOY.bg, opacity: 1 - exit, fontFamily: FONT, clipPath: `inset(0 ${(1 - wipe) * 100}% 0 0)` }}>
      <div style={{ position: "absolute", left: 0, right: 0, top: 330, textAlign: "center" }}>
        <span style={{ display: "inline-block", padding: "10px 34px", borderRadius: 999, background: `${color}22`, border: `3px solid ${color}`, color, fontSize: 52, fontWeight: 900, letterSpacing: "0.1em", transform: `scale(${1.6 - 0.6 * k})` }}>
          {no}
        </span>
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 450, textAlign: "center", fontSize: 170, fontWeight: 900, color: TOY.text, textShadow: `0 0 50px ${color}`, transform: `scale(${1.5 - 0.5 * snap((d - 2) / 7)})`, opacity: clamp((d - 2) / 3, 0, 1) }}>
        {title}
      </div>
      {sub && (
        <div style={{ position: "absolute", left: 0, right: 0, top: 680, textAlign: "center", fontSize: 48, fontWeight: 800, color: TOY.muted, opacity: clamp((d - 8) / 6, 0, 1) }}>{sub}</div>
      )}
    </div>
  );
};

/** 带箭头的注解：文字框居中放在 (x, y)（自动夹在画面内），箭头指向屏幕点 (tx, ty) */
export const Note: React.FC<{
  f: number;
  at: number;
  out: number;
  tx: number;
  ty: number;
  x: number;
  y: number;
  children: string;
  color?: string;
  size?: number;
}> = ({ f, at, out, tx, ty, x, y, children, color = "#fff", size = 52 }) => {
  if (f < at || f >= out + 6) return null;
  const k = snap((f - at) / 8);
  const o = f >= out ? 1 - (f - out) / 6 : 1;
  const w = children.length * size * 0.98 + 66;
  const h = size * 1.3 + 28;
  const sx = clamp(x, w / 2 + 50, 1920 - w / 2 - 50);
  const sy = clamp(y, 170 + h / 2, 1000 - h / 2);
  const ex = sx + (tx - sx) * k;
  const ey = sy + (ty - sy) * k;
  const ang = Math.atan2(ty - sy, tx - sx);
  const hx = (d: number, s2: number) => `${tx - Math.cos(ang) * d - Math.sin(ang) * s2} ${ty - Math.sin(ang) * d + Math.cos(ang) * s2}`;
  return (
    <div style={{ position: "absolute", inset: 0, zIndex: 64, opacity: o, pointerEvents: "none" }}>
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
        <line x1={sx} y1={sy} x2={ex} y2={ey} stroke="#000" strokeOpacity={0.6} strokeWidth={10} strokeLinecap="round" />
        <line x1={sx} y1={sy} x2={ex} y2={ey} stroke={color} strokeWidth={5} strokeLinecap="round" />
        {k > 0.9 && (
          <>
            <circle cx={tx} cy={ty} r={16} fill="none" stroke={color} strokeWidth={4} />
            <circle cx={tx} cy={ty} r={6} fill={color} />
            <path d={`M ${hx(46, 16)} L ${hx(20, 0)} L ${hx(46, -16)} Z`} fill={color} />
          </>
        )}
      </svg>
      <div
        style={{
          position: "absolute",
          left: sx,
          top: sy,
          transform: `translate(-50%, -50%) scale(${0.7 + 0.3 * k})`,
          padding: "14px 30px",
          borderRadius: 18,
          background: "rgba(6,11,22,0.92)",
          border: `3px solid ${color}`,
          color: "#fff",
          fontFamily: FONT,
          fontSize: size,
          fontWeight: 900,
          whiteSpace: "nowrap",
          boxShadow: `0 0 30px ${color}66`,
          opacity: clamp(k * 2, 0, 1),
        }}
      >
        {children}
      </div>
    </div>
  );
};

/** 底部大字幕（第二人称旁白式），一行 */
export const Line: React.FC<{ f: number; at: number; out: number; children: React.ReactNode; y?: number; size?: number; color?: string }> = ({
  f,
  at,
  out,
  children,
  y = 860,
  size = 60,
  color = "#fff",
}) => {
  if (f < at || f >= out + 5) return null;
  const k = snap((f - at) / 6);
  const o = f >= out ? 1 - (f - out) / 5 : 1;
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: y, textAlign: "center", zIndex: 67, opacity: o * clamp(k * 2, 0, 1), transform: `translateY(${(1 - k) * 24}px)` }}>
      <span style={{ display: "inline-block", padding: "12px 34px", borderRadius: 16, background: "rgba(6,11,22,0.78)", fontFamily: FONT, fontSize: size, fontWeight: 900, color, whiteSpace: "nowrap" }}>{children}</span>
    </div>
  );
};
