import React, { useEffect } from "react";
import { useCurrentFrame, useRemotionEnvironment } from "remotion";
import { BeijingStage } from "../../ep01/BeijingStage";
import { MANIFEST, originById } from "../../ep01/data";
import { areaAt, loadField, rushMixAt } from "../../ep01/fields";
import { clamp, easeInOutCubic, easeOutCubic, lerp } from "../../ep01/geo";
import { FPS, TIMELINE } from "../../ep01/timeline";
import { DocSubtitle } from "../../ep01/ui";

const ACT = TIMELINE.acts.act_05;
const tRel = (clipId: string) => TIMELINE.clipById[clipId].startSec - ACT.startSec;

// Extended Act 05 duration: 34.5s (1035 frames @ 30fps) for generous, gentle cinematic outro
export const ACT05_V2_DUR_SEC = 34.5;
export const ACT05_V2_FRAMES = Math.round(ACT05_V2_DUR_SEC * FPS);

const T_05_02 = tRel("sec_05_02"); // ~4.30s: "我们把北京的等时图做成了一个免费的互动网页..."
const T_05_03 = tRel("sec_05_03"); // ~11.72s: "选一个你家或者公司附近的地标，拖动时间轴..."
const T_DEMO_END = TIMELINE.clipById.sec_05_03.endSec - ACT.startSec + 1.0; // ~18.23s: give 1.0s extra to admire 03:00 bloom
const T_CREDITS_IN = T_DEMO_END + 1.45; // ~19.68s: gentle breather before credits fade in
const T_FADE_BLACK = ACT05_V2_DUR_SEC - 3.2; // 31.3s -> 34.5s: 3.2s velvety fade to black

const GLIMPSE_CARDS: {
  origin: ReturnType<typeof originById>;
  pitchFrom: number;
  pitchTo: number;
  yawFrom: number;
  yawTo: number;
}[] = [
  { origin: originById("yizhuang"), pitchFrom: 28, pitchTo: 16, yawFrom: -9, yawTo: -2 },
  { origin: originById("tongzhou"), pitchFrom: 20, pitchTo: 9, yawFrom: 10, yawTo: 2 },
  { origin: originById("daxing"), pitchFrom: 31, pitchTo: 18, yawFrom: -7, yawTo: 1 },
  { origin: originById("hlg"), pitchFrom: 24, pitchTo: 0, yawFrom: 8, yawTo: 0 },
];

const DEMO_HLG = originById("hlg");
const DEMO_GUOMAO = originById("guomao");

const DATA_CREDITS = [
  {
    kicker: "ROAD TOPOLOGY",
    title: "道路拓扑",
    main: "OpenStreetMap",
    sub: "© OpenStreetMap contributors (ODbL)\n阿里云 DataV 行政区划",
  },
  {
    kicker: "TRAFFIC MODEL",
    title: "拥堵与建模",
    main: "高德交通分析报告",
    sub: "BPR 路阻模型 · 24h 离线估算\n140 整点实测综合误差 12.5%",
  },
  {
    kicker: "PRODUCTION",
    title: "视频与互动网页",
    main: "Remotion × Antigravity",
    sub: "程序化地理可视化渲染\nPC / 手机全端互动小组件",
  },
  {
    kicker: "SOUND & MUSIC",
    title: "配乐与声景",
    main: "DOVA-SYNDROME",
    sub: "Light of the Earth · 東京通勤ラッシュ\n星の降る日に · 克制微音效设计",
  },
];

export const Act05_Outro_V2: React.FC = () => {
  const frame = useCurrentFrame();
  useRemotionEnvironment();
  const t = frame / FPS;

  useEffect(() => {
    GLIMPSE_CARDS.forEach((c) => {
      loadField(c.origin.id, 18);
    });
    for (let hr = 0; hr < 24; hr++) {
      loadField(DEMO_GUOMAO.id, hr);
    }
  }, []);

  // Phase 1 (0 -> T_05_02): 4 landmarks cross-dissolve
  const cardDur = T_05_02 / GLIMPSE_CARDS.length;
  const xfade = 0.48;
  const isFirstThree = t < cardDur * 3 + xfade;

  // Phase 2 (T_05_02 -> T_DEMO_END): Synchronized PC + Mobile latest web UI demo
  const webAppear = easeOutCubic(clamp((t - T_05_02) / 0.9, 0, 1));
  const phoneAppear = easeOutCubic(clamp((t - (T_05_02 + 0.45)) / 0.95, 0, 1));
  const demoFadeOut = easeInOutCubic(clamp((t - T_DEMO_END) / 1.35, 0, 1));
  const demoVis = webAppear * (1 - demoFadeOut);

  // Phase 3 (T_CREDITS_IN -> T_FADE_BLACK): Soft, unhurried cinematic credits
  const creditsIn = easeInOutCubic(clamp((t - T_CREDITS_IN) / 1.5, 0, 1));
  const fadeToBlack = easeInOutCubic(clamp((t - T_FADE_BLACK) / (ACT05_V2_DUR_SEC - T_FADE_BLACK), 0, 1));

  // Interactive demo timeline (mirrors latest web/index.html)
  const openMenuAt = T_05_03 + 0.75;
  const switchAt = T_05_03 + 1.55;
  const bloomDur = 0.95;
  const dragStart = T_05_03 + 2.65;
  const dragEnd = T_DEMO_END - 0.65;

  const menuOpen =
    t >= openMenuAt && t < switchAt + 0.18
      ? easeOutCubic(clamp((t - openMenuAt) / 0.22, 0, 1)) * clamp((switchAt + 0.18 - t) / 0.18, 0, 1)
      : 0;

  const demoOrigin = t < switchAt ? DEMO_HLG : DEMO_GUOMAO;
  const demoSpread = t < switchAt ? 60 : 60 * easeOutCubic(clamp((t - switchAt) / bloomDur, 0, 1));
  const flyP = t < switchAt ? 0 : easeOutCubic(clamp((t - switchAt) / 0.55, 0, 1));
  const demoPan: [number, number] = t < switchAt ? [0, 0] : [lerp(120, 0, flyP), lerp(-95, 0, flyP)];

  const demoHour =
    t < dragStart
      ? 18.0
      : lerp(18.0, 3.0, easeInOutCubic(clamp((t - dragStart) / Math.max(0.5, dragEnd - dragStart), 0, 1)));
  const demoArea = areaAt(demoOrigin, demoHour, Math.max(10, demoSpread));
  const demoRush = rushMixAt(MANIFEST.diurnal_delay, demoHour);
  const demoAccent = demoRush > 0.66 ? "#fb7185" : demoRush > 0.33 ? "#f59e0b" : "#38bdf8";
  const demoAccentSoft = demoRush > 0.66 ? "rgba(251,113,133,0.18)" : demoRush > 0.33 ? "rgba(245,158,11,0.18)" : "rgba(56,189,248,0.18)";
  const clockStr = `${String(Math.floor(demoHour)).padStart(2, "0")}:${String(Math.floor((demoHour % 1) * 60)).padStart(2, "0")}`;

  // PC window dimensions: 1180 x 720 (positioned slightly left so mobile sits cleanly on right)
  const PC_W = 1180;
  const PC_H = 720;
  // Dock inside PC: width 640 centered -> left=270..910; playBtn(38+14=52) + shareBtn(38+14=52)
  // Track inside PC: x from 270+18+52=340 to 910-18-52=840 (width 500), y ~ 658
  const pillTrackX = 340 + clamp(demoHour / 23, 0, 1) * 500;
  const cursorStart = T_05_03 - 0.2;
  const cursorAlpha = clamp((t - cursorStart) / 0.25, 0, 1) * (1 - demoFadeOut * 1.4);
  let cursorX = 520;
  let cursorY = 330;
  let cursorClicking = false;
  if (t >= cursorStart && t < openMenuAt + 0.15) {
    const p = easeInOutCubic(clamp((t - cursorStart) / Math.max(0.2, openMenuAt - cursorStart), 0, 1));
    cursorX = lerp(520, 108, p);
    cursorY = lerp(330, 84, p);
    cursorClicking = Math.abs(t - openMenuAt) < 0.12;
  } else if (t >= openMenuAt + 0.15 && t < switchAt + 0.2) {
    const p = easeInOutCubic(clamp((t - (openMenuAt + 0.15)) / Math.max(0.2, switchAt - (openMenuAt + 0.15)), 0, 1));
    cursorX = 108;
    cursorY = lerp(84, 166, p);
    cursorClicking = Math.abs(t - switchAt) < 0.13;
  } else if (t >= switchAt + 0.2) {
    const moveP = easeInOutCubic(clamp((t - (switchAt + 0.2)) / 0.85, 0, 1));
    cursorX = lerp(108, pillTrackX, moveP);
    cursorY = lerp(166, 658, moveP);
    cursorClicking = t >= dragStart && t <= dragEnd;
  }

  // 24h area curve SVG points
  const curveVals = Array.from({ length: 24 }, (_, h) => demoOrigin.areas_24[h][5]);
  const curveMax = Math.max(...curveVals, 1);
  const curveMin = Math.min(...curveVals);
  const curvePts = curveVals
    .map((v, h) => `${((h / 23) * 100).toFixed(2)},${(24 - ((v - curveMin) / (curveMax - curveMin || 1)) * 20).toFixed(2)}`)
    .join(" ");
  const curveAreaPath = `M 0,26 L ${curvePts.replace(/ /g, " L ")} L 100,26 Z`;
  const curNormX = clamp(demoHour / 23, 0, 1) * 100;
  const curNormY = 24 - ((areaAt(demoOrigin, demoHour, 60) - curveMin) / (curveMax - curveMin || 1)) * 20;

  // Background stage gentle drift during credits breather
  const bgDrift = t > T_DEMO_END ? easeInOutCubic(clamp((t - T_DEMO_END) / 14.0, 0, 1)) : 0;
  // Match EP01Root.tsx's 0.65s gentle fade-in at act boundary
  const actFadeIn = clamp(t / 0.65, 0, 1);

  return (
    <div style={{ position: "absolute", inset: 0, background: "#060B16", overflow: "hidden" }}>
      <div style={{ position: "absolute", inset: 0, opacity: actFadeIn }}>
      {/* Base continuous stage (Card 4 -> Demo backdrop -> Serene late-night credits backdrop) */}
      {(() => {
        const card4Start = cardDur * 3;
        const settleP = easeInOutCubic(clamp((t - (card4Start - xfade * 0.5)) / (cardDur + xfade * 0.5), 0, 1));
        const stageScale = t < T_05_02 ? lerp(1.16, 1.0, settleP) : lerp(1.0, 1.07, bgDrift);
        const stagePitch = t < T_05_02 ? lerp(GLIMPSE_CARDS[3].pitchFrom, 0, settleP) : lerp(0, 10, bgDrift);
        const stageYaw = t < T_05_02 ? lerp(GLIMPSE_CARDS[3].yawFrom, 0, settleP) : lerp(0, -3, bgDrift);
        const card4In = easeInOutCubic(clamp((t - (card4Start - xfade * 0.5)) / xfade, 0, 1));
        const bgBlur = creditsIn * 2.5;
        const bgBright = 1 - creditsIn * 0.72;
        return (
          <div
            style={{
              position: "absolute",
              inset: 0,
              opacity: t < card4Start - xfade ? 0 : card4In,
              filter:
                creditsIn > 0.02
                  ? `blur(${bgBlur.toFixed(1)}px) brightness(${bgBright.toFixed(2)}) saturate(${(1 - creditsIn * 0.2).toFixed(2)})`
                  : undefined,
            }}
          >
            <BeijingStage
              manifest={MANIFEST}
              origin={demoOrigin}
              hour={demoHour}
              spreadMin={demoSpread}
              cameraScale={stageScale}
              cameraPan={demoPan}
              cameraPitch={stagePitch}
              cameraYaw={stageYaw}
              timeSec={t}
              launchAtSec={t >= switchAt ? switchAt : undefined}
              hud={webAppear < 0.99 ? "minimal" : "none"}
              hudOpacity={1 - webAppear}
              chapterLabel="北京 · 18:00 晚高峰"
            />
          </div>
        );
      })()}

      {/* First 3 landmark glimpse cards */}
      {isFirstThree &&
        GLIMPSE_CARDS.slice(0, 3).map((card, i) => {
          const cStart = i * cardDur;
          const cEnd = (i + 1) * cardDur;
          const inA = i === 0 ? 1 : easeInOutCubic(clamp((t - (cStart - xfade * 0.5)) / xfade, 0, 1));
          const outA = easeInOutCubic(clamp((cEnd + xfade * 0.5 - t) / xfade, 0, 1));
          const cardAlpha = Math.min(inA, outA);
          const localP = clamp((t - (cStart - xfade * 0.5)) / Math.max(0.2, cardDur + xfade), 0, 1);
          return (
            <div
              key={card.origin.id}
              style={{
                position: "absolute",
                inset: 0,
                opacity: cardAlpha,
                visibility: cardAlpha > 0.005 ? "visible" : "hidden",
                pointerEvents: "none",
              }}
            >
              <BeijingStage
                manifest={MANIFEST}
                origin={card.origin}
                hour={18}
                spreadMin={60}
                cameraScale={lerp(1.08, 1.2, easeOutCubic(localP))}
                cameraPitch={lerp(card.pitchFrom, card.pitchTo, easeOutCubic(localP))}
                cameraYaw={lerp(card.yawFrom, card.yawTo, easeOutCubic(localP))}
                timeSec={t}
                hud="minimal"
                chapterLabel="北京 · 18:00 晚高峰"
              />
            </div>
          );
        })}

      {/* Phase 2: Synchronized PC + Mobile Interactive Web Demo (100% aligned with latest web/index.html) */}
      {t >= T_05_02 - 0.1 && demoVis > 0.005 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            opacity: demoVis,
            transform: `scale(${lerp(0.96, 1.0, webAppear) * lerp(1.0, 0.965, demoFadeOut)})`,
            pointerEvents: "none",
            fontFamily: "'Noto Sans SC', Inter, sans-serif",
          }}
        >
          {/* Ambient luminous backdrop (shows subtle blurred Beijing road network + dynamic accent rim glow) */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: `radial-gradient(ellipse 68% 58% at 44% 52%, ${demoAccentSoft} 0%, rgba(6,11,22,0.28) 54%, rgba(4,8,18,0.68) 100%)`,
              backdropFilter: "blur(5px)",
            }}
          />
          {/* Subtle architectural dot-grid texture for studio depth */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              opacity: 0.22,
              backgroundImage: "radial-gradient(rgba(148,163,184,0.35) 1px, transparent 1px)",
              backgroundSize: "32px 32px",
            }}
          />

          {/* Minimal top kicker only (clean, uncrowded editorial framing) */}
          <div
            style={{
              position: "absolute",
              top: 94,
              left: 0,
              right: 0,
              textAlign: "center",
              fontSize: 12,
              letterSpacing: 4.5,
              color: demoAccent,
              fontWeight: 700,
              opacity: 0.88,
            }}
          >
            INTERACTIVE ISOCHRONE MAP
          </div>

          {/* ===== A. PC Browser Window (left:170..1350, top:176..896, centered map inside!) ===== */}
          <div
            style={{
              position: "absolute",
              left: 170,
              top: 176,
              width: PC_W,
              height: PC_H,
              borderRadius: 16,
              border: "1px solid rgba(148,163,184,0.28)",
              boxShadow: "0 30px 90px rgba(0,0,0,0.78)",
              overflow: "hidden",
              background: "#060B16",
            }}
          >
            {/* Live-synced BeijingStage centered INSIDE the PC viewport (fixes off-center map!) */}
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: "52%",
                width: 1920,
                height: 1080,
                transform: "translate(-50%, -50%) scale(0.70)",
                transformOrigin: "center center",
              }}
            >
              <BeijingStage
                manifest={MANIFEST}
                origin={demoOrigin}
                hour={demoHour}
                spreadMin={demoSpread}
                cameraScale={1.0}
                cameraPan={demoPan}
                cameraPitch={0}
                cameraYaw={0}
                timeSec={t}
                launchAtSec={t >= switchAt ? switchAt : undefined}
                hud="none"
              />
            </div>

            {/* Browser chrome bar */}
            <div
              style={{
                position: "relative",
                zIndex: 8,
                height: 42,
                background: "rgba(11, 18, 32, 0.94)",
                borderBottom: "1px solid rgba(148,163,184,0.16)",
                display: "flex",
                alignItems: "center",
                padding: "0 18px",
                gap: 9,
              }}
            >
              <span style={{ width: 10, height: 10, borderRadius: 99, background: "rgba(248,113,113,0.72)" }} />
              <span style={{ width: 10, height: 10, borderRadius: 99, background: "rgba(251,191,36,0.72)" }} />
              <span style={{ width: 10, height: 10, borderRadius: 99, background: "rgba(52,211,153,0.72)" }} />
              <div
                style={{
                  marginLeft: 16,
                  padding: "4px 16px",
                  borderRadius: 6,
                  background: "rgba(30, 41, 59, 0.72)",
                  color: "#CBD5E1",
                  fontSize: 13.5,
                  fontFamily: "Inter, monospace",
                  letterSpacing: 0.3,
                }}
              >
                https://www.bilibili.com/toy/city-reach-circle/index.html
              </div>
              <div style={{ marginLeft: "auto", fontSize: 12, color: "rgba(148,163,184,0.72)", letterSpacing: 1 }}>
                DESKTOP · 网页版
              </div>
            </div>

            {/* 1. Top-left Origin Pill (.pill-btn) */}
            <div style={{ position: "absolute", left: 22, top: 62 }}>
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 7,
                  height: 42,
                  padding: "0 16px",
                  borderRadius: 999,
                  background: "rgba(8, 13, 26, 0.80)",
                  border: "1px solid rgba(148,163,184,0.22)",
                  boxShadow: "0 12px 32px rgba(0,0,0,0.45)",
                  color: "#F8FAFC",
                  fontSize: 14.5,
                  fontWeight: 600,
                }}
              >
                <span>北京</span>
                <span style={{ color: "rgba(148,163,184,0.45)", fontWeight: 400 }}>·</span>
                <span>{demoOrigin.name}</span>
                <span style={{ fontSize: 11, opacity: 0.65, marginLeft: 2 }}>▾</span>
              </div>

              {menuOpen > 0.02 && (
                <div
                  style={{
                    marginTop: 8,
                    width: 210,
                    padding: "8px",
                    borderRadius: 14,
                    background: "rgba(10, 16, 30, 0.94)",
                    border: "1px solid rgba(148,163,184,0.22)",
                    boxShadow: "0 16px 44px rgba(0,0,0,0.58)",
                    opacity: menuOpen,
                    transform: `translateY(${((1 - menuOpen) * -6).toFixed(1)}px)`,
                  }}
                >
                  {[
                    { id: "hlg", name: "回龙观" },
                    { id: "guomao", name: "国贸 CBD" },
                    { id: "zgc", name: "中关村" },
                    { id: "xidan", name: "西单" },
                    { id: "tty", name: "天通苑" },
                  ].map((item) => {
                    const isHover = item.id === "guomao" && t >= openMenuAt + 0.4;
                    const isAct = demoOrigin.id === item.id || isHover;
                    return (
                      <div
                        key={item.id}
                        style={{
                          padding: "7px 12px",
                          marginBottom: 2,
                          borderRadius: 8,
                          fontSize: 14,
                          fontWeight: isAct ? 700 : 400,
                          color: isAct ? "#F8FAFC" : "rgba(203,213,225,0.72)",
                          background: isAct ? `${demoAccent}28` : "transparent",
                        }}
                      >
                        {item.name}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 2. Top-right Compact Hero KPI Pill (LATEST web/index.html single-line pill!) */}
            <div
              style={{
                position: "absolute",
                right: 22,
                top: 62,
                height: 42,
                padding: "0 6px 0 18px",
                borderRadius: 999,
                background: "rgba(8, 13, 26, 0.80)",
                border: "1px solid rgba(148,163,184,0.22)",
                boxShadow: "0 12px 32px rgba(0,0,0,0.45)",
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span
                style={{
                  fontSize: 21,
                  fontWeight: 800,
                  color: "#FFFFFF",
                  fontVariantNumeric: "tabular-nums",
                  letterSpacing: -0.5,
                }}
              >
                {Math.round(demoArea).toLocaleString("en-US")}
              </span>
              <span style={{ fontSize: 12.5, color: "rgba(203,213,225,0.68)", fontWeight: 500 }}>km²</span>
              <div
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 999,
                  background: "rgba(255,255,255,0.06)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "rgba(203,213,225,0.72)",
                  fontSize: 13,
                  fontWeight: 700,
                }}
              >
                ?
              </div>
            </div>

            {/* 3. Bottom Dock (LATEST web/index.html 2-row layout with share button) */}
            <div
              style={{
                position: "absolute",
                left: "50%",
                bottom: 22,
                transform: "translateX(-50%)",
                width: 640,
                padding: "12px 18px 11px",
                borderRadius: 22,
                background: "rgba(8, 13, 26, 0.82)",
                border: "1px solid rgba(148,163,184,0.22)",
                boxShadow: "0 16px 44px rgba(0,0,0,0.55)",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              {/* Row 1: Duration slider + 3 quick time ticks */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                <div
                  style={{
                    flex: 1,
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "4px 10px",
                    borderRadius: 12,
                    background: "rgba(255,255,255,0.045)",
                  }}
                >
                  <span style={{ fontSize: 11.5, color: "rgba(203,213,225,0.68)", whiteSpace: "nowrap" }}>
                    开多久{" "}
                    <strong style={{ color: demoAccent, fontSize: 13, fontWeight: 700, marginLeft: 3 }}>
                      {Math.round(demoSpread)} 分钟
                    </strong>
                  </span>
                  <div style={{ position: "relative", flex: 1, height: 20, display: "flex", alignItems: "center" }}>
                    <div
                      style={{
                        width: "100%",
                        height: 5,
                        borderRadius: 99,
                        background: "rgba(148,163,184,0.25)",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          width: `${clamp(demoSpread / 60, 0, 1) * 100}%`,
                          height: "100%",
                          borderRadius: 99,
                          background: `linear-gradient(90deg, ${demoAccentSoft}, ${demoAccent})`,
                        }}
                      />
                    </div>
                    <div
                      style={{
                        position: "absolute",
                        left: `${clamp(demoSpread / 60, 0, 1) * 100}%`,
                        width: 15,
                        height: 15,
                        borderRadius: 99,
                        transform: "translateX(-50%)",
                        background: "#F8FAFC",
                        boxShadow: `0 0 0 2.5px ${demoAccent}, 0 2px 8px rgba(0,0,0,0.5)`,
                      }}
                    />
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  {[
                    { label: "凌晨", active: demoHour < 5 },
                    { label: "早高峰", active: demoHour >= 7 && demoHour <= 9.5 },
                    { label: "晚高峰", active: demoHour >= 16.5 && demoHour <= 19.5 },
                  ].map((tk) => (
                    <div
                      key={tk.label}
                      style={{
                        padding: "4px 9px",
                        borderRadius: 999,
                        fontSize: 11.5,
                        fontWeight: tk.active ? 700 : 400,
                        color: tk.active ? demoAccent : "rgba(203,213,225,0.64)",
                        background: tk.active ? demoAccentSoft : "transparent",
                      }}
                    >
                      {tk.label}
                    </div>
                  ))}
                </div>
              </div>

              {/* Row 2: Play button + 24h waveform slider + Share button */}
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <div
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 99,
                    background: demoAccent,
                    color: "#060B16",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <svg width={15} height={15} viewBox="0 0 24 24" fill="#060B16">
                    <polygon points="7,4 20,12 7,20" />
                  </svg>
                </div>

                <div style={{ position: "relative", flex: 1, height: 34, display: "flex", alignItems: "center" }}>
                  <svg
                    viewBox="0 0 100 26"
                    preserveAspectRatio="none"
                    style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
                  >
                    <path d={curveAreaPath} fill={demoAccentSoft} />
                    <polyline points={curvePts} fill="none" stroke={demoAccent} strokeWidth={1.6} />
                    <circle cx={curNormX} cy={curNormY} r={2.4} fill="#FFFFFF" stroke={demoAccent} strokeWidth={1} />
                  </svg>
                  <div
                    style={{
                      position: "absolute",
                      left: `${curNormX}%`,
                      transform: "translateX(-50%)",
                      height: 24,
                      padding: "0 10px",
                      borderRadius: 999,
                      background: "#F8FAFC",
                      color: "#060B16",
                      fontSize: 11,
                      fontWeight: 800,
                      display: "flex",
                      alignItems: "center",
                      whiteSpace: "nowrap",
                      boxShadow: `0 2px 10px rgba(0,0,0,0.45), 0 0 0 1.5px ${demoAccent}`,
                    }}
                  >
                    {clockStr} 出发
                  </div>
                </div>

                {/* New Share Poster button */}
                <div
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 99,
                    background: "rgba(255,255,255,0.07)",
                    border: "1px solid rgba(148,163,184,0.22)",
                    color: "#E2E8F0",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <circle cx="18" cy="5" r="3" />
                    <circle cx="6" cy="12" r="3" />
                    <circle cx="18" cy="19" r="3" />
                    <line x1="8.6" y1="13.5" x2="15.4" y2="17.5" />
                    <line x1="15.4" y1="6.5" x2="8.6" y2="10.5" />
                  </svg>
                </div>
              </div>
            </div>

            {/* Procedural mouse cursor inside PC window */}
            {cursorAlpha > 0.01 && (
              <svg
                width={26}
                height={26}
                viewBox="0 0 28 28"
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  opacity: cursorAlpha,
                  transform: `translate3d(${cursorX.toFixed(2)}px, ${cursorY.toFixed(2)}px, 0) scale(${cursorClicking ? 0.86 : 1})`,
                  filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.65))",
                }}
              >
                <path
                  d="M4 3 L4 22 L9.5 17.2 L13.5 25 L16.8 23.4 L12.8 15.6 L19.8 15.6 Z"
                  fill="#FFFFFF"
                  stroke="#0F172A"
                  strokeWidth={1.6}
                />
              </svg>
            )}
          </div>

          {/* ===== B. Flagship Ultra-Thin Bezel Phone Mockup (bottom-aligned with PC at y=896) ===== */}
          <div
            style={{
              position: "absolute",
              right: 170,
              top: 252,
              width: 312,
              height: 644,
              borderRadius: 48,
              padding: 5.5,
              background: "linear-gradient(155deg, #475569 0%, #1E293B 24%, #0F172A 65%, #334155 100%)",
              border: "1px solid rgba(226,232,240,0.28)",
              boxShadow:
                "0 36px 96px rgba(0,0,0,0.85), 0 0 0 1px rgba(255,255,255,0.12) inset, 0 0 24px rgba(56,189,248,0.08)",
              opacity: phoneAppear,
              transform: `translateY(${((1 - phoneAppear) * 28).toFixed(1)}px)`,
            }}
          >
            {/* Subtle titanium side hardware buttons */}
            <div style={{ position: "absolute", left: -2.5, top: 112, width: 2.5, height: 24, borderRadius: "2px 0 0 2px", background: "rgba(148,163,184,0.5)" }} />
            <div style={{ position: "absolute", left: -2.5, top: 152, width: 2.5, height: 42, borderRadius: "2px 0 0 2px", background: "rgba(148,163,184,0.5)" }} />
            <div style={{ position: "absolute", left: -2.5, top: 204, width: 2.5, height: 42, borderRadius: "2px 0 0 2px", background: "rgba(148,163,184,0.5)" }} />
            <div style={{ position: "absolute", right: -2.5, top: 168, width: 2.5, height: 62, borderRadius: "0 2px 2px 0", background: "rgba(148,163,184,0.5)" }} />

            {/* Phone inner screen (ultra-thin 5.5px bezel, 42.5px radius) */}
            <div
              style={{
                position: "relative",
                width: "100%",
                height: "100%",
                borderRadius: 42.5,
                overflow: "hidden",
                background: "#060B16",
                boxShadow: "0 0 0 1.5px #020617",
              }}
            >
              {/* Live-synced BeijingStage scaled cleanly into vertical phone viewport */}
              <div
                style={{
                  position: "absolute",
                  left: "50%",
                  top: "50%",
                  width: 1920,
                  height: 1080,
                  transform: "translate(-50%, -50%) scale(0.60)",
                  transformOrigin: "center center",
                }}
              >
                <BeijingStage
                  manifest={MANIFEST}
                  origin={demoOrigin}
                  hour={demoHour}
                  spreadMin={demoSpread}
                  cameraScale={1.0}
                  cameraPan={demoPan}
                  cameraPitch={0}
                  cameraYaw={0}
                  timeSec={t}
                  launchAtSec={t >= switchAt ? switchAt : undefined}
                  hud="none"
                />
              </div>

              {/* Compact flagship Dynamic Island + subtle status bar */}
              <div
                style={{
                  position: "absolute",
                  top: 10,
                  left: 20,
                  right: 20,
                  height: 18,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  zIndex: 12,
                }}
              >
                <span style={{ fontSize: 10.5, fontWeight: 700, color: "rgba(248,250,252,0.88)", fontVariantNumeric: "tabular-nums" }}>
                  {clockStr}
                </span>
                <div
                  style={{
                    width: 68,
                    height: 18,
                    borderRadius: 99,
                    background: "#020617",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "flex-end",
                    paddingRight: 6,
                    boxShadow: "0 0 0 0.5px rgba(255,255,255,0.08)",
                  }}
                >
                  <span style={{ width: 6, height: 6, borderRadius: 99, background: "radial-gradient(circle, #1e3a5f 0%, #020617 75%)" }} />
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <span style={{ fontSize: 9, fontWeight: 700, color: "rgba(248,250,252,0.82)" }}>5G</span>
                  <div style={{ width: 17, height: 8.5, borderRadius: 2.5, border: "1px solid rgba(248,250,252,0.65)", padding: 1 }}>
                    <div style={{ width: "82%", height: "100%", borderRadius: 1, background: "#F8FAFC" }} />
                  </div>
                </div>
              </div>

              {/* Mobile Top Bar: Origin Pill + Compact Area Pill */}
              <div
                style={{
                  position: "absolute",
                  top: 38,
                  left: 12,
                  right: 12,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 6,
                  zIndex: 10,
                }}
              >
                <div
                  style={{
                    height: 32,
                    padding: "0 11px",
                    borderRadius: 99,
                    background: "rgba(8, 13, 26, 0.84)",
                    border: "1px solid rgba(148,163,184,0.22)",
                    color: "#F8FAFC",
                    fontSize: 11.5,
                    fontWeight: 600,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <span>北京</span>
                  <span style={{ opacity: 0.45 }}>·</span>
                  <span>{demoOrigin.name}</span>
                  <span style={{ fontSize: 9, opacity: 0.65 }}>▾</span>
                </div>
                <div
                  style={{
                    height: 32,
                    padding: "0 11px",
                    borderRadius: 99,
                    background: "rgba(8, 13, 26, 0.84)",
                    border: "1px solid rgba(148,163,184,0.22)",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <span style={{ fontSize: 13.5, fontWeight: 800, color: "#FFF", fontVariantNumeric: "tabular-nums" }}>
                    {Math.round(demoArea).toLocaleString("en-US")}
                  </span>
                  <span style={{ fontSize: 10, color: "rgba(203,213,225,0.68)" }}>km²</span>
                </div>
              </div>

              {/* Mobile Bottom Dock */}
              <div
                style={{
                  position: "absolute",
                  left: 12,
                  right: 12,
                  bottom: 24,
                  padding: "10px 12px",
                  borderRadius: 20,
                  background: "rgba(8, 13, 26, 0.88)",
                  border: "1px solid rgba(148,163,184,0.22)",
                  boxShadow: "0 12px 32px rgba(0,0,0,0.6)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 9,
                  zIndex: 10,
                }}
              >
                {/* Mobile Row 1: Duration slider + Share button */}
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div
                    style={{
                      flex: 1,
                      display: "flex",
                      alignItems: "center",
                      gap: 7,
                      padding: "4px 8px",
                      borderRadius: 10,
                      background: "rgba(255,255,255,0.05)",
                    }}
                  >
                    <span style={{ fontSize: 10, color: demoAccent, fontWeight: 700, whiteSpace: "nowrap" }}>
                      {Math.round(demoSpread)}分
                    </span>
                    <div style={{ flex: 1, height: 4, borderRadius: 99, background: "rgba(148,163,184,0.28)" }}>
                      <div
                        style={{
                          width: `${clamp(demoSpread / 60, 0, 1) * 100}%`,
                          height: "100%",
                          borderRadius: 99,
                          background: demoAccent,
                        }}
                      />
                    </div>
                  </div>
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 99,
                      background: demoAccentSoft,
                      color: demoAccent,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
                      <circle cx="18" cy="5" r="3" />
                      <circle cx="6" cy="12" r="3" />
                      <circle cx="18" cy="19" r="3" />
                      <line x1="8.6" y1="13.5" x2="15.4" y2="17.5" />
                      <line x1="15.4" y1="6.5" x2="8.6" y2="10.5" />
                    </svg>
                  </div>
                </div>

                {/* Mobile Row 2: Play + 24h waveform + pill */}
                <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                  <div
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: 99,
                      background: demoAccent,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <svg width={12} height={12} viewBox="0 0 24 24" fill="#060B16">
                      <polygon points="7,4 20,12 7,20" />
                    </svg>
                  </div>
                  <div style={{ position: "relative", flex: 1, height: 26, display: "flex", alignItems: "center" }}>
                    <svg
                      viewBox="0 0 100 26"
                      preserveAspectRatio="none"
                      style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
                    >
                      <path d={curveAreaPath} fill={demoAccentSoft} />
                      <polyline points={curvePts} fill="none" stroke={demoAccent} strokeWidth={1.8} />
                    </svg>
                    <div
                      style={{
                        position: "absolute",
                        left: `${clamp(curNormX, 18, 82)}%`,
                        transform: "translateX(-50%)",
                        height: 20,
                        padding: "0 7px",
                        borderRadius: 99,
                        background: "#F8FAFC",
                        color: "#060B16",
                        fontSize: 9.5,
                        fontWeight: 800,
                        display: "flex",
                        alignItems: "center",
                        whiteSpace: "nowrap",
                        boxShadow: `0 0 0 1.2px ${demoAccent}`,
                      }}
                    >
                      {clockStr}
                    </div>
                  </div>
                </div>
              </div>

              {/* iOS Home Indicator */}
              <div
                style={{
                  position: "absolute",
                  left: "50%",
                  bottom: 8,
                  transform: "translateX(-50%)",
                  width: 108,
                  height: 4,
                  borderRadius: 99,
                  background: "rgba(248, 250, 252, 0.42)",
                  zIndex: 12,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Phase 3: Pure Cinema End Credits (zero Dashboard boxes, airy editorial typography over serene night map) */}
      {creditsIn > 0.005 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            opacity: creditsIn,
            background: "radial-gradient(ellipse 75% 65% at 50% 50%, rgba(4,8,18,0.28) 0%, rgba(3,6,14,0.78) 100%)",
            fontFamily: "'Noto Sans SC', Inter, sans-serif",
            zIndex: 22,
          }}
        >
          {/* Poetic closing line */}
          <div
            style={{
              fontSize: 34,
              fontWeight: 400,
              letterSpacing: 6,
              color: "rgba(248, 250, 252, 0.94)",
              marginBottom: 24,
              transform: `translateY(${((1 - creditsIn) * 12).toFixed(1)}px)`,
              textShadow: "0 4px 30px rgba(0,0,0,0.7)",
            }}
          >
            愿你在每一程出发里，都能从容抵达
          </div>

          {/* Hairline divider */}
          <div
            style={{
              width: 56,
              height: 1,
              background: "linear-gradient(90deg, transparent, rgba(148,163,184,0.5), transparent)",
              marginBottom: 62,
            }}
          />

          {/* Borderless, box-free 4-column cinema credits */}
          <div style={{ display: "flex", alignItems: "flex-start", gap: 0, marginBottom: 74 }}>
            {DATA_CREDITS.map((card, idx) => {
              const itemP = easeOutCubic(clamp((t - (T_CREDITS_IN + 0.35 + idx * 0.28)) / 0.9, 0, 1));
              return (
                <div
                  key={card.title}
                  style={{
                    width: 280,
                    padding: "0 28px",
                    borderLeft: idx > 0 ? "1px solid rgba(226, 232, 240, 0.12)" : "none",
                    transform: `translateY(${((1 - itemP) * 10).toFixed(1)}px)`,
                    opacity: itemP,
                    textAlign: "left",
                  }}
                >
                  <div
                    style={{
                      fontSize: 11.5,
                      letterSpacing: 2.2,
                      color: "rgba(148, 163, 184, 0.72)",
                      fontWeight: 500,
                      marginBottom: 10,
                    }}
                  >
                    {card.title}
                  </div>
                  <div
                    style={{
                      fontSize: 17.5,
                      fontWeight: 600,
                      color: "rgba(248, 250, 252, 0.92)",
                      letterSpacing: 0.4,
                      marginBottom: 12,
                    }}
                  >
                    {card.main}
                  </div>
                  <div
                    style={{
                      fontSize: 12.5,
                      lineHeight: 1.8,
                      color: "rgba(203, 213, 225, 0.58)",
                      whiteSpace: "pre-line",
                    }}
                  >
                    {card.sub}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Clean, unboxed interactive map URL */}
          {(() => {
            const urlP = easeOutCubic(clamp((t - (T_CREDITS_IN + 1.55)) / 0.95, 0, 1));
            return (
              <div
                style={{
                  opacity: urlP,
                  transform: `translateY(${((1 - urlP) * 8).toFixed(1)}px)`,
                  display: "flex",
                  alignItems: "center",
                  gap: 14,
                  fontSize: 15.5,
                  letterSpacing: 1.4,
                  color: "rgba(226, 232, 240, 0.78)",
                }}
              >
                <span style={{ color: "rgba(125, 211, 252, 0.85)", fontWeight: 500 }}>互动地图</span>
                <span style={{ opacity: 0.35 }}>·</span>
                <span style={{ fontFamily: "Inter, sans-serif", letterSpacing: 0.8, color: "rgba(248, 250, 252, 0.88)" }}>
                  bilibili.com/toy/city-reach-circle
                </span>
              </div>
            );
          })()}
        </div>
      )}

      {/* Velvety 3.2s fade to black at the very end */}
      {fadeToBlack > 0.002 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "#02050D",
            opacity: fadeToBlack,
            zIndex: 40,
            pointerEvents: "none",
          }}
        />
      )}
      </div>

      {/* Global cinema subtitle layer (identical to EP01Root.tsx) */}
      <DocSubtitle segments={TIMELINE.subtitles} globalSec={ACT.startSec + t} bottom={54} />
    </div>
  );
};
