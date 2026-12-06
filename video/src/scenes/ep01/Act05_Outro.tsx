import React, { useEffect } from "react";
import { useCurrentFrame, useRemotionEnvironment } from "remotion";
import { BeijingStage } from "../../ep01/BeijingStage";
import { MANIFEST, originById } from "../../ep01/data";
import { areaAt, loadField, rushMixAt } from "../../ep01/fields";
import { clamp, easeInOutCubic, easeOutCubic, lerp } from "../../ep01/geo";
import { FINAL_HOLD_SEC, FPS, TIMELINE } from "../../ep01/timeline";

const ACT = TIMELINE.acts.act_05;
const ACT_DUR = ACT.endSec - ACT.startSec;
const FREEZE_T = ACT_DUR - FINAL_HOLD_SEC; // 最后 2.0s 完整冻结所有动态子组件（Intentional Final Hold）

const tRel = (clipId: string) => TIMELINE.clipById[clipId].startSec - ACT.startSec;

const T_05_02 = tRel("sec_05_02"); // "我们把北京的等时图做成了一个免费的互动网页..."
const T_05_03 = tRel("sec_05_03"); // "选一个你家或者公司附近的地标，拖动时间轴..."
const T_CREDITS = TIMELINE.clipById.sec_05_03.endSec - ACT.startSec + 0.55; // 旁白结束后进入数据来源与开源鸣谢卡

const GLIMPSE_CARDS: { origin: ReturnType<typeof originById>; pitchFrom: number; pitchTo: number; yawFrom: number; yawTo: number }[] = [
  { origin: originById("yizhuang"), pitchFrom: 28, pitchTo: 16, yawFrom: -9, yawTo: -2 },
  { origin: originById("tongzhou"), pitchFrom: 20, pitchTo: 9, yawFrom: 10, yawTo: 2 },
  { origin: originById("daxing"), pitchFrom: 31, pitchTo: 18, yawFrom: -7, yawTo: 1 },
  { origin: originById("hlg"), pitchFrom: 24, pitchTo: 0, yawFrom: 8, yawTo: 0 },
];

const DEMO_HLG = originById("hlg");
const DEMO_GUOMAO = originById("guomao");
const DATA_CREDITS = [
  { kicker: "ROAD TOPOLOGY", title: "道路拓扑", main: "OpenStreetMap", sub: "© OpenStreetMap contributors (ODbL)\n阿里云 DataV 行政区划" },
  { kicker: "TRAFFIC MODEL", title: "拥堵与建模", main: "高德交通分析报告", sub: "BPR 路阻模型 · 24h 离线估算\n140 整点实测综合误差 12.5%" },
  { kicker: "PRODUCTION", title: "视频制作", main: "Remotion × Antigravity", sub: "AI 协作程序化地理可视化渲染\n豆包语音合成 3.0 旁白" },
  { kicker: "SOUND & MUSIC", title: "配乐与声景", main: "Freesound CC0", sub: "开源钢琴弦乐配乐\n城市深夜环境声景" },
];

export const Act05_Outro: React.FC = () => {
  const frame = useCurrentFrame();
  useRemotionEnvironment();
  // 冻结终帧：最后 2.0s 保持像素级完全静止（满足 QC final-frame hold 检查）
  const rawT = frame / FPS;
  const t = Math.min(rawT, FREEZE_T);

  // 提前预热 4 张切卡地标 + 国贸 CBD 24h 标量场，全程零加载卡顿！
  useEffect(() => {
    GLIMPSE_CARDS.forEach((c) => {
      loadField(c.origin.id, 18);
    });
    for (let hr = 0; hr < 24; hr++) {
      loadField(DEMO_GUOMAO.id, hr);
    }
  }, []);

  // 阶段 1 (0 -> T_05_02): 4 座新地标切卡快剪，第 4 张（回龙观 18:00）直接无缝停住并唤出互动网页窗口，零多余切场！
  const cardDur = T_05_02 / GLIMPSE_CARDS.length;
  const xfade = 0.48;
  // 前 3 张在 T_05_02 前切完；第 4 张就是下方的连续主舞台（回龙观 18:00），直接接管进入网页演示！
  const isFirstThree = t < cardDur * 3 + xfade;

  // 阶段 2 (T_05_02 -> T_CREDITS): 高保真程序化互动网页 UI 演示
  // 阶段 3 (T_CREDITS -> end): 数据来源、建模说明与开源鸣谢收尾（不承诺下期，克制定格）
  const webAppear = easeOutCubic(clamp((t - T_05_02) / 0.85, 0, 1));
  const pollAppear = easeOutCubic(clamp((t - T_CREDITS) / 0.9, 0, 1));

  // 网页演示交互状态（100% 还原真实 web/index.html 交互流程）：
  // 1) T_05_02 -> T_05_03+0.6: 回龙观 18:00 稳定展示，浏览器窗口浮现
  // 2) T_05_03+0.6 -> T_05_03+1.0: 光标移到左上角胶囊按钮点击，弹出地标下拉菜单
  // 3) T_05_03+1.55 (switchAt): 光标点击“国贸 CBD”，菜单收起，镜头平滑移向国贸并从 0 -> 60 min 展开等时圈！
  // 4) T_05_03+2.6 -> T_CREDITS-0.35: 光标移到底部 24h 白色胶囊滑块，从 18:00 拖向 03:00，晚高峰红绽放为深夜青蓝！
  const openMenuAt = T_05_03 + 0.75;
  const switchAt = T_05_03 + 1.55;
  const bloomDur = 0.95;
  const dragStart = T_05_03 + 2.65;
  const dragEnd = T_CREDITS - 0.35;

  const menuOpen =
    t >= openMenuAt && t < switchAt + 0.18
      ? easeOutCubic(clamp((t - openMenuAt) / 0.22, 0, 1)) * clamp((switchAt + 0.18 - t) / 0.18, 0, 1)
      : 0;

  const demoOrigin = t < switchAt ? DEMO_HLG : DEMO_GUOMAO;
  const demoSpread = t < switchAt ? 60 : 60 * easeOutCubic(clamp((t - switchAt) / bloomDur, 0, 1));
  // 切换地标时的镜头平滑移动感（从左上回龙观顺滑移位到右下国贸 CBD，再展开）
  const flyP = t < switchAt ? 0 : easeOutCubic(clamp((t - switchAt) / 0.55, 0, 1));
  const demoPan: [number, number] = t < switchAt ? [0, 0] : [lerp(120, 0, flyP), lerp(-95, 0, flyP)];

  const demoHour =
    t < dragStart
      ? 18.0
      : lerp(18.0, 3.0, easeInOutCubic(clamp((t - dragStart) / Math.max(0.5, dragEnd - dragStart), 0, 1)));
  const demoArea = areaAt(demoOrigin, demoHour, Math.max(10, demoSpread));
  const demoRush = rushMixAt(MANIFEST.diurnal_delay, demoHour);
  const demoAccent = demoRush > 0.66 ? "#fb7185" : demoRush > 0.33 ? "#f59e0b" : "#38bdf8";
  const demoStateLabel = demoRush > 0.66 ? "晚高峰" : demoRush > 0.33 ? "平峰" : "深夜畅通";

  // 程序化光标位置（精确对齐真实 web/index.html 控件坐标，浏览器框宽 1360 高 750）
  // 左上角胶囊按钮：left: 22, top: 64 -> 中心 (110, 85)
  // 下拉菜单“国贸 CBD”项：left: 22, top: 114 + 44 -> 中心 (110, 166)
  // 底部 24h 滑块：dock 宽 680 居中(left:340..1020)，playBtn 占 52px，滑轨 x: 410..996 (宽 586)，pill y: 696
  const pillTrackX = 410 + clamp(demoHour / 23, 0, 1) * 586;
  const cursorStart = T_05_03 - 0.2;
  const cursorAlpha =
    clamp((t - cursorStart) / 0.25, 0, 1) * clamp((1 - pollAppear * 2), 0, 1);
  let cursorX = 540;
  let cursorY = 340;
  let cursorClicking = false;
  if (t >= cursorStart && t < openMenuAt + 0.15) {
    const p = easeInOutCubic(clamp((t - cursorStart) / Math.max(0.2, openMenuAt - cursorStart), 0, 1));
    cursorX = lerp(540, 118, p);
    cursorY = lerp(340, 86, p);
    cursorClicking = Math.abs(t - openMenuAt) < 0.12;
  } else if (t >= openMenuAt + 0.15 && t < switchAt + 0.2) {
    const p = easeInOutCubic(clamp((t - (openMenuAt + 0.15)) / Math.max(0.2, switchAt - (openMenuAt + 0.15)), 0, 1));
    cursorX = 118;
    cursorY = lerp(86, 168, p);
    cursorClicking = Math.abs(t - switchAt) < 0.13;
  } else if (t >= switchAt + 0.2) {
    const moveP = easeInOutCubic(clamp((t - (switchAt + 0.2)) / 0.85, 0, 1));
    cursorX = lerp(118, pillTrackX, moveP);
    cursorY = lerp(168, 694, moveP);
    cursorClicking = t >= dragStart && t <= dragEnd;
  }

  // 底部 24h 面积呼吸曲线点位（与 web/index.html #areaCurveSvg 完全一致）
  const curveVals = Array.from({ length: 24 }, (_, h) => demoOrigin.areas_24[h][5]);
  const curveMax = Math.max(...curveVals, 1);
  const curveMin = Math.min(...curveVals);
  const curvePts = curveVals
    .map((v, h) => `${((h / 23) * 100).toFixed(2)},${(24 - ((v - curveMin) / (curveMax - curveMin || 1)) * 20).toFixed(2)}`)
    .join(" ");
  const curNormX = clamp(demoHour / 23, 0, 1) * 100;
  const curNormY = 24 - ((areaAt(demoOrigin, demoHour, 60) - curveMin) / (curveMax - curveMin || 1)) * 20;

  return (
    <div style={{ position: "absolute", inset: 0, background: "#060B16", overflow: "hidden" }}>
      {/* 底层主舞台：直接作为第 4 张切卡（回龙观 18:00）平滑回正并原位唤出互动网页窗口，零二次切场！ */}
      {(() => {
        const card4Start = cardDur * 3;
        const settleP = easeInOutCubic(clamp((t - (card4Start - xfade * 0.5)) / (cardDur + xfade * 0.5), 0, 1));
        const stageScale = t < T_05_02 ? lerp(1.16, 1.0, settleP) : 1.0;
        const stagePitch = t < T_05_02 ? lerp(GLIMPSE_CARDS[3].pitchFrom, 0, settleP) : 0;
        const stageYaw = t < T_05_02 ? lerp(GLIMPSE_CARDS[3].yawFrom, 0, settleP) : 0;
        const card4In = easeInOutCubic(clamp((t - (card4Start - xfade * 0.5)) / xfade, 0, 1));
        return (
          <div
            style={{
              position: "absolute",
              inset: 0,
              opacity: t < card4Start - xfade ? 0 : card4In,
              filter: pollAppear > 0.05 ? `blur(${(pollAppear * 12).toFixed(1)}px) brightness(${(1 - pollAppear * 0.45).toFixed(2)})` : undefined,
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
              hud={t < T_05_02 + 0.2 ? "minimal" : "none"}
              chapterLabel="北京 · 18:00 晚高峰"
            />
          </div>
        );
      })()}

      {/* 前 3 张新地标切卡（亦庄桥 -> 通州北苑 -> 大兴黄村），自然叠化交棒给底层回龙观 */}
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
                cameraScale={lerp(1.08, 1.20, easeOutCubic(localP))}
                cameraPitch={lerp(card.pitchFrom, card.pitchTo, easeOutCubic(localP))}
                cameraYaw={lerp(card.yawFrom, card.yawTo, easeOutCubic(localP))}
                timeSec={t}
                hud="minimal"
                chapterLabel="北京 · 18:00 晚高峰"
              />
            </div>
          );
        })}

      {/* 阶段 2：高保真程序化互动网页 UI 框架（与 web/index.html 视觉 100% 统一） */}
      {t >= T_05_02 - 0.1 && (
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: 76,
            width: 1360,
            height: 750,
            transform: `translateX(-50%) scale(${lerp(0.95, 1.0, webAppear)})`,
            opacity: webAppear * (1 - pollAppear * 0.88),
            borderRadius: 14,
            border: "1px solid rgba(148,163,184,0.28)",
            boxShadow: "0 28px 90px rgba(0,0,0,0.72)",
            overflow: "hidden",
            pointerEvents: "none",
            background: "rgba(6, 11, 22, 0.22)",
          }}
        >
          {/* 极简浏览器顶栏 */}
          <div
            style={{
              height: 44,
              background: "rgba(11, 18, 32, 0.94)",
              borderBottom: "1px solid rgba(148,163,184,0.16)",
              display: "flex",
              alignItems: "center",
              padding: "0 18px",
              gap: 10,
            }}
          >
            <span style={{ width: 10, height: 10, borderRadius: 99, background: "rgba(248,113,113,0.7)" }} />
            <span style={{ width: 10, height: 10, borderRadius: 99, background: "rgba(251,191,36,0.7)" }} />
            <span style={{ width: 10, height: 10, borderRadius: 99, background: "rgba(52,211,153,0.7)" }} />
            <div
              style={{
                marginLeft: 18,
                padding: "4px 16px",
                borderRadius: 6,
                background: "rgba(30, 41, 59, 0.72)",
                color: "#CBD5E1",
                fontSize: 14,
                fontFamily: "Inter, monospace",
                letterSpacing: 0.4,
              }}
            >
              https://kcccn.github.io/city-reach-circle/
            </div>
          </div>

          {/* 1. 左上角真实胶囊按钮 (.pill-btn)：北京 | 回龙观 ▾ + 点击展开的毛玻璃下拉菜单 */}
          <div style={{ position: "absolute", left: 22, top: 64, fontFamily: "'Noto Sans SC', Inter, sans-serif" }}>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                height: 42,
                padding: "0 16px",
                borderRadius: 999,
                background: "rgba(8, 13, 26, 0.82)",
                border: "1px solid rgba(148,163,184,0.22)",
                boxShadow: "0 10px 30px rgba(0,0,0,0.45)",
                color: "#F8FAFC",
                fontSize: 15,
                fontWeight: 600,
              }}
            >
              <span>北京</span>
              <span style={{ color: "rgba(148,163,184,0.45)", fontWeight: 400 }}>|</span>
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
                        fontSize: 14.5,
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

          {/* 2. 右上角真实 Hero KPI 卡片 (.hero-kpi) */}
          <div
            style={{
              position: "absolute",
              right: 22,
              top: 64,
              padding: "14px 20px",
              borderRadius: 18,
              background: "rgba(8, 13, 26, 0.80)",
              border: "1px solid rgba(148,163,184,0.18)",
              boxShadow: "0 12px 36px rgba(0,0,0,0.45)",
              textAlign: "right",
              fontFamily: "Inter, 'Noto Sans SC', sans-serif",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            <div style={{ fontSize: 13, color: "rgba(203,213,225,0.68)" }}>
              <strong style={{ color: "#F8FAFC" }}>
                {String(Math.floor(demoHour)).padStart(2, "0")}:{String(Math.floor((demoHour % 1) * 60)).padStart(2, "0")}
              </strong>{" "}
              出发 · 1 小时
              <span style={{ color: demoAccent, fontWeight: 700, marginLeft: 6 }}>{demoStateLabel}</span>
            </div>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "flex-end", gap: 5, marginTop: 2 }}>
              <span style={{ fontSize: 36, fontWeight: 800, color: "#FFFFFF", letterSpacing: -0.8, lineHeight: 1.08 }}>
                {Math.round(demoArea).toLocaleString("en-US")}
              </span>
              <span style={{ fontSize: 13, color: "rgba(203,213,225,0.68)", fontWeight: 500 }}>km²</span>
            </div>
            <div style={{ marginTop: 3, fontSize: 12.5, fontWeight: 600, color: demoAccent }}>
              {demoOrigin.name} · 实时驾车可达圈
            </div>
          </div>

          {/* 3. 底部居中真实悬浮毛玻璃 Dock (.timeline-dock) */}
          <div
            style={{
              position: "absolute",
              left: "50%",
              bottom: 22,
              transform: "translateX(-50%)",
              width: 680,
              padding: "12px 18px 11px",
              borderRadius: 22,
              background: "rgba(8, 13, 26, 0.84)",
              border: "1px solid rgba(148,163,184,0.18)",
              boxShadow: "0 14px 40px rgba(0,0,0,0.52)",
              display: "flex",
              flexDirection: "column",
              gap: 10,
              fontFamily: "Inter, 'Noto Sans SC', sans-serif",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {/* Row 1: 驾车时长滑块 + 快捷时段跳转 */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <div
                style={{
                  flex: 1,
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "5px 10px",
                  borderRadius: 12,
                  background: "rgba(255,255,255,0.045)",
                }}
              >
                <span style={{ fontSize: 11.5, color: "rgba(203,213,225,0.68)", whiteSpace: "nowrap" }}>
                  驾车 <strong style={{ color: demoAccent, fontSize: 13 }}>{Math.round(demoSpread)} min</strong>
                </span>
                <div style={{ position: "relative", flex: 1, height: 5, borderRadius: 99, background: "rgba(148,163,184,0.25)" }}>
                  <div
                    style={{
                      width: `${clamp(demoSpread / 60, 0, 1) * 100}%`,
                      height: "100%",
                      borderRadius: 99,
                      background: `linear-gradient(90deg, ${demoAccent}44, ${demoAccent})`,
                    }}
                  />
                  <div
                    style={{
                      position: "absolute",
                      left: `${clamp(demoSpread / 60, 0, 1) * 100}%`,
                      top: "50%",
                      width: 14,
                      height: 14,
                      borderRadius: 99,
                      background: "#F8FAFC",
                      boxShadow: `0 0 0 2.5px ${demoAccent}`,
                      transform: "translate(-50%, -50%)",
                    }}
                  />
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11.5 }}>
                {[
                  { label: "03:00", active: demoHour < 5 },
                  { label: "早高峰", active: demoHour >= 7 && demoHour <= 9.5 },
                  { label: "午间", active: demoHour >= 11 && demoHour <= 14 },
                  { label: "晚高峰", active: demoHour >= 16.5 && demoHour <= 19.5 },
                ].map((tk) => (
                  <span
                    key={tk.label}
                    style={{
                      padding: "4px 8px",
                      borderRadius: 999,
                      color: tk.active ? demoAccent : "rgba(203,213,225,0.62)",
                      background: tk.active ? `${demoAccent}24` : "transparent",
                      fontWeight: tk.active ? 600 : 400,
                    }}
                  >
                    {tk.label}
                  </span>
                ))}
              </div>
            </div>

            {/* Row 2: 圆形播放键 + 24h 面积曲线 + 白色胶囊时间滑块 */}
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
                  fontSize: 13,
                  fontWeight: 900,
                  flexShrink: 0,
                }}
              >
                ▶
              </div>
              <div style={{ position: "relative", flex: 1, height: 50 }}>
                {/* 24h 面积呼吸曲线 */}
                <svg viewBox="0 0 100 26" preserveAspectRatio="none" style={{ position: "absolute", top: 0, left: 0, width: "100%", height: 24, overflow: "visible" }}>
                  <polyline points={curvePts} fill="none" stroke="rgba(248,250,252,0.45)" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
                  <circle cx={curNormX} cy={curNormY} r={2.2} fill="#FFFFFF" />
                </svg>
                {/* 进度细线 */}
                <div style={{ position: "absolute", left: 0, right: 0, bottom: 22, height: 2, background: "rgba(148,163,184,0.22)", borderRadius: 2 }}>
                  <div style={{ width: `${curNormX}%`, height: "100%", background: `linear-gradient(90deg, transparent, ${demoAccent})`, borderRadius: 2 }} />
                </div>
                {/* 白色胶囊滑块 (18:00 出发) */}
                <div
                  style={{
                    position: "absolute",
                    left: `${curNormX}%`,
                    bottom: 0,
                    transform: "translateX(-50%)",
                    height: 20,
                    padding: "0 9px",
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
                  {String(Math.floor(demoHour)).padStart(2, "0")}:{String(Math.floor((demoHour % 1) * 60)).padStart(2, "0")} 出发
                </div>
              </div>
            </div>
          </div>

          {/* 程序化平滑光标（GPU translate3d + 柔和淡入，零起手跳帧） */}
          {cursorAlpha > 0.01 && (
            <svg
              width={28}
              height={28}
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
      )}

      {/* 阶段 3：静默数据来源、建模说明与互动网址收尾卡（克制纪录片质感，最后 2.0s 完整定格） */}
      {pollAppear > 0.01 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            opacity: pollAppear,
            transform: `translateY(${(1 - pollAppear) * 14}px)`,
            fontFamily: "'Noto Sans SC', Inter, sans-serif",
            zIndex: 22,
          }}
        >
          <div style={{ fontSize: 15, letterSpacing: 4.5, color: "#38bdf8", fontWeight: 600, marginBottom: 56 }}>
            DATA &amp; METHODOLOGY · 数据来源与方法说明
          </div>
          <div style={{ display: "flex", gap: 26, marginBottom: 76 }}>
            {DATA_CREDITS.map((card, idx) => {
              const itemP = easeOutCubic(clamp((t - (T_CREDITS + 0.15 + idx * 0.18)) / 0.48, 0, 1));
              return (
                <div
                  key={card.title}
                  style={{
                    width: 268,
                    minHeight: 272,
                    padding: "36px 24px 34px",
                    borderRadius: 16,
                    background: "rgba(8, 13, 26, 0.84)",
                    border: `1px solid rgba(56, 189, 248, ${(0.18 + 0.24 * itemP).toFixed(2)})`,
                    boxShadow: "0 18px 48px rgba(0, 0, 0, 0.52)",
                    transform: `translateY(${((1 - itemP) * 14).toFixed(1)}px)`,
                    opacity: 0.25 + 0.75 * itemP,
                    textAlign: "left",
                    display: "flex",
                    flexDirection: "column",
                  }}
                >
                  <div style={{ minHeight: 108 }}>
                    <div style={{ fontSize: 11.5, letterSpacing: 2.6, color: "#38bdf8", fontWeight: 700, marginBottom: 10 }}>
                      {card.kicker}
                    </div>
                    <div style={{ fontSize: 15, color: "rgba(148, 163, 184, 0.88)", fontWeight: 500, marginBottom: 12 }}>
                      {card.title}
                    </div>
                    <div style={{ fontSize: 19, fontWeight: 800, color: "#F8FAFC", letterSpacing: 0.3 }}>
                      {card.main}
                    </div>
                  </div>
                  <div
                    style={{
                      marginTop: 18,
                      paddingTop: 18,
                      borderTop: "1px solid rgba(148, 163, 184, 0.14)",
                      fontSize: 13.5,
                      lineHeight: 1.65,
                      color: "rgba(203, 213, 225, 0.78)",
                      whiteSpace: "pre-line",
                    }}
                  >
                    {card.sub}
                  </div>
                </div>
              );
            })}
          </div>
          <div
            style={{
              padding: "11px 28px",
              borderRadius: 999,
              background: "rgba(15, 23, 42, 0.86)",
              border: "1px solid rgba(56, 189, 248, 0.36)",
              color: "#E2E8F0",
              fontSize: 18,
              fontFamily: "Inter, 'Noto Sans SC', sans-serif",
              letterSpacing: 0.8,
            }}
          >
            免费互动网页 · kcccn.github.io/city-reach-circle
          </div>
        </div>
      )}
    </div>
  );
};
