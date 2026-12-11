import React from "react";
import { useCurrentFrame } from "remotion";
import { MANIFEST, originById } from "../ep01/data";
import { clamp, projectY, viewForOrigin } from "../ep01/geo";
import { CWStage, type MapPin } from "../cw4/CWStage";
import { hitEnv, shake, FONT } from "../cw4/beat";
import { camTrack, focusPan, snap, type Cam } from "../cw4/cam";
import { C, Flash, Grain, Letterbox, NUMSTYLE, Shockwave, Slam, SpeedLines, TypeText } from "../cw4/fx";
import { endAt, type Cue } from "../cw4/sfx";
import derived from "../cw4/derived.json";
import { BOOM as BOOM_F, PIANO_BARS, beatsIn, db, downIn } from "./beat5";
import { Line, TOY } from "./toy";

type XY = [number, number];
const START = 2997;
const ZGC = originById("zgc");
const PKX = originById("pkx");
const A = derived.airport;
const [WKS, FT, LF] = A.nodes;
const ZGC_PKX_03 = ZGC.to_landmarks.pkx[3] as number;

const PIANO = 3011;
/* 钢琴段自由节奏：用 B 段小节长度从 BOOM 往前推的虚拟强拍 */
const [L1, L2, L3, L4, READY] = PIANO_BARS;
const BOOM = db(BOOM_F); // 3330（v4 写 3323，实测早 7 帧）
const N1 = db(3543);
const N2 = db(3703);
const LAND = db(3810);
const MSG1 = db(3863);
const MSG2 = db(3917);
const REVEAL = db(3970);
const PUNCH = db(4023);
const END = 4077;
const BARS = downIn(BOOM + 1, LAND);

const LINES: [number, string][] = [
  [L1, "傍晚 6 点。"],
  [L2, "朋友从大连起飞，空中约 1 小时。"],
  [L3, "你从中关村出发，去大兴机场接机。"],
  [L4, `直线 ${A.zgc_to_pkx_km} 公里。凌晨开车只要 ${Math.round(ZGC_PKX_03)} 分钟。`],
];

/** 蔓延分钟：节点精确落在强拍上 */
function spreadAt(f: number) {
  const keys: [number, number][] = [
    [BOOM, 0],
    [N1, WKS.min],
    [N2, FT.min],
    [LAND, 60],
  ];
  if (f <= BOOM) return 0;
  for (let i = 1; i < keys.length; i++) {
    if (f <= keys[i][0]) {
      const [f0, m0] = keys[i - 1];
      const [f1, m1] = keys[i];
      return m0 + (m1 - m0) * ((f - f0) / (f1 - f0));
    }
  }
  return 60;
}

export const p5Cues: Cue[] = (() => {
  const c: Cue[] = [{ at: START, s: "chime", v: 0.85 }];
  c.push({ at: PIANO, s: "sub_boom", v: 0.55 }, { at: PIANO, s: "glitch", v: 0.4 });
  LINES.forEach(([at, t]) => {
    for (let i = 0; i < t.length; i += 2) c.push({ at: at + i, s: "key_type", v: 0.22 });
  });
  c.push(endAt(BOOM, "riser_2bar", 0.6));
  c.push({ at: BOOM, s: "shockwave", v: 0.9 }, { at: BOOM, s: "plane_flyby", v: 0.7 }, { at: BOOM, s: "sub_boom", v: 0.8 });
  beatsIn(BOOM + 1, LAND).forEach((f) => c.push({ at: f, s: "tick_lo", v: BARS.includes(f) ? 0.35 : 0.16 }));
  BARS.forEach((f) => c.push({ at: f, s: "whoosh_s", v: 0.3 }));
  c.push({ at: N1, s: "ping", v: 0.6 }, { at: N1, s: "hit", v: 0.5 });
  c.push({ at: N2, s: "ping", v: 0.6 }, { at: N2, s: "hit", v: 0.55 });
  c.push({ at: LAND, s: "chime", v: 0.85 }, { at: LAND, s: "hit", v: 0.7 });
  c.push({ at: MSG1, s: "wechat_pop", v: 0.9 }, { at: MSG2, s: "wechat_pop", v: 0.9 });
  c.push({ at: REVEAL, s: "whoosh_l", v: 0.65 }, { at: REVEAL + 14, s: "hit", v: 0.6 });
  c.push({ at: PUNCH, s: "metal_impact", v: 0.95 }, { at: PUNCH, s: "sub_boom", v: 0.8 });
  return c;
})();

/* 航班卡 */
const Flight: React.FC<{ f: number }> = ({ f }) => {
  if (f < BOOM) return null;
  const p = clamp((f - BOOM) / (LAND - BOOM), 0, 1);
  const landed = f >= LAND;
  const col = landed ? C.green : C.gold;
  const enter = snap((f - BOOM) / 10);
  const x0 = 470,
    y0 = 60,
    cx = 270,
    cy = -10,
    x1 = 70,
    y1 = 150;
  const q = 1 - p;
  const px = q * q * x0 + 2 * q * p * cx + p * p * x1;
  const py = q * q * y0 + 2 * q * p * cy + p * p * y1;
  const ang = (Math.atan2(2 * q * (cy - y0) + 2 * p * (y1 - cy), 2 * q * (cx - x0) + 2 * p * (x1 - cx)) * 180) / Math.PI;
  return (
    <div
      style={{
        position: "absolute",
        left: 70,
        top: 60,
        width: 560,
        padding: "22px 26px",
        borderRadius: 20,
        background: "rgba(8,12,22,0.86)",
        border: `2px solid ${col}66`,
        boxShadow: `0 0 ${30 + hitEnv(f, [LAND], 8) * 50}px ${col}44`,
        fontFamily: FONT,
        zIndex: 62,
        opacity: enter,
        transform: `translateX(${(1 - enter) * -80}px)`,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 34, fontWeight: 900, color: C.white }}>朋友 · 航班</span>
        <span style={{ fontSize: 28, fontWeight: 900, color: col, padding: "2px 14px", borderRadius: 99, background: `${col}22` }}>
          {landed ? "已落地" : f >= BOOM ? "飞行中" : "待起飞"}
        </span>
      </div>
      <svg width={510} height={180} viewBox="0 0 520 180" style={{ display: "block", marginTop: 6 }}>
        <path d={`M ${x0} ${y0} Q ${cx} ${cy} ${x1} ${y1}`} fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth={3} strokeDasharray="8 8" />
        <path d={`M ${x0} ${y0} Q ${cx} ${cy} ${x1} ${y1}`} fill="none" stroke={col} strokeWidth={5} pathLength={100} strokeDasharray={`${p * 100} 100`} />
        <circle cx={x0} cy={y0} r={7} fill="#fff" />
        <text x={x0 - 12} y={y0 + 40} fill="#CBD5E1" fontSize={26} fontWeight={800} textAnchor="end">
          大连
        </text>
        <circle cx={x1} cy={y1} r={landed ? 11 : 7} fill={col} />
        <text x={x1 + 20} y={y1 + 10} fill="#fff" fontSize={28} fontWeight={900}>
          北京大兴机场
        </text>
        <g transform={`translate(${px},${py}) rotate(${ang})`}>
          <path d="M 18 0 L -10 -12 L -5 0 L -10 12 Z" fill="#fff" />
        </g>
      </svg>
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <div style={{ flex: 1, height: 8, borderRadius: 99, background: "rgba(255,255,255,0.12)" }}>
          <div style={{ width: `${p * 100}%`, height: "100%", borderRadius: 99, background: col }} />
        </div>
        <span style={{ ...NUMSTYLE, fontSize: 32, fontWeight: 900, color: col }}>{Math.round(p * 60)} / 60 分</span>
      </div>
    </div>
  );
};

/* 微信对话 */
const Chat: React.FC<{ f: number }> = ({ f }) => {
  if (f < MSG1) return null;
  const b1 = snap((f - MSG1) / 8);
  const b2 = snap((f - MSG2) / 8);
  const bubble = (txt: string, me: boolean, k: number) => (
    <div style={{ display: "flex", justifyContent: me ? "flex-end" : "flex-start", marginTop: 18, opacity: k, transform: `scale(${0.6 + 0.4 * k})`, transformOrigin: me ? "100% 50%" : "0% 50%" }}>
      {!me && <div style={{ width: 64, height: 64, borderRadius: 12, background: "#64748B", marginRight: 14, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 30, fontWeight: 900, color: "#fff" }}>友</div>}
      <div style={{ padding: "14px 24px", borderRadius: 14, background: me ? "#95EC69" : "#FFFFFF", color: "#111", fontSize: 44, fontWeight: 800 }}>{txt}</div>
    </div>
  );
  return (
    <div style={{ position: "absolute", right: 90, top: 380, width: 620, padding: "20px 26px 28px", borderRadius: 22, background: "rgba(237,237,237,0.96)", fontFamily: FONT, zIndex: 63, boxShadow: "0 20px 60px rgba(0,0,0,0.6)", opacity: f >= PUNCH ? 1 - clamp((f - PUNCH) / 6, 0, 1) : 1 }}>
      <div style={{ textAlign: "center", fontSize: 26, fontWeight: 700, color: "#666" }}>朋友</div>
      {bubble("我到了，你在哪？", false, b1)}
      {f >= MSG2 && bubble("快到了", true, b2)}
    </div>
  );
};

export const P5Airport: React.FC = () => {
  const f = useCurrentFrame() + START;
  const spread = spreadAt(f);

  /* 镜头：钢琴段慢推 → BOOM 追逐前沿 → 落地定格 → 急拉远揭示 31.5 km */
  const mid: XY = [(ZGC.wgs[0] + PKX.wgs[0]) / 2, (ZGC.wgs[1] + PKX.wgs[1]) / 2];
  const vz = viewForOrigin(ZGC);
  const ps = 600 / Math.abs(projectY(vz, PKX.wgs[1]) - projectY(vz, ZGC.wgs[1]));
  const piano0: Cam = { scale: ps, pitch: 4, yaw: 0, pan: focusPan(ZGC, mid, ps, [330, -50]) };
  const piano1: Cam = { scale: ps * 1.08, pitch: 10, yaw: 0, pan: focusPan(ZGC, mid, ps * 1.08, [330, -50]) };
  const chaseAt = (wgs: XY, s = 2.3): Cam => ({ scale: s, pitch: 38, yaw: -4, pan: focusPan(ZGC, wgs, s, [180, 120]) });
  const reveal: Cam = { scale: 1.45, pitch: 24, yaw: 0, pan: focusPan(ZGC, [(LF.wgs[0] + PKX.wgs[0]) / 2, (LF.wgs[1] + PKX.wgs[1]) / 2 + 0.05], 1.45, [180, 40]) };
  const cam = camTrack(f, [
    { f: PIANO, cam: piano0 },
    { f: BOOM - 2, cam: piano1 },
    { f: BOOM + 8, cam: chaseAt(ZGC.wgs as XY, 2.6), ease: snap },
    { f: N1, cam: chaseAt(WKS.wgs as XY) },
    { f: N2, cam: chaseAt(FT.wgs as XY) },
    { f: LAND, cam: chaseAt(LF.wgs as XY, 2.5) },
    { f: REVEAL, cam: chaseAt(LF.wgs as XY, 2.6) },
    { f: REVEAL + 14, cam: reveal, ease: snap },
  ]);
  /* 追逐段：每个强拍硬切一次机位（低空追 ↔ 高空俯拍） */
  const barI = BARS.filter((b) => f >= b).length;
  const camShot: Cam = f > BOOM + 8 && f < LAND && barI % 2 === 1 ? { scale: cam.scale * 0.78, pitch: cam.pitch - 18, yaw: cam.yaw + 9, pan: [cam.pan[0] * 0.78, cam.pan[1] * 0.78] } : cam;
  const punch = 1 + hitEnv(f, [PIANO, BOOM, N1, N2, LAND, PUNCH], 5) * 0.05 + hitEnv(f, BARS, 4, 8) * 0.03;
  const sh = shake(f, [
    { at: BOOM, amp: 30 },
    { at: LAND, amp: 12 },
    { at: PUNCH, amp: 22 },
    { at: PIANO, amp: 10 },
  ]);

  const pianoMode = f < BOOM;
  const pins: MapPin[] = [
    { id: "zgc", at: ZGC.wgs as XY, label: "中关村 · 你", progress: pianoMode ? clamp((f - L3) / 10, 0, 1) : 0, color: C.red, labelSide: "right" },
    { id: "pkx", at: PKX.wgs as XY, label: "大兴机场", progress: f >= L2 ? clamp((f - L2) / 10, 0, 1) : 0, color: f >= LAND ? C.green : C.gold, labelSide: "right" },
  ];
  if (!pianoMode) {
    [WKS, FT, LF].forEach((n, i) => {
      const at = [N1, N2, LAND][i];
      if (f >= at) pins.push({ id: n.id, at: n.wgs as XY, label: `${n.name} ${n.min} 分`, progress: clamp((f - at) / 8, 0, 1), color: i === 2 ? C.red : C.white, labelSide: "left" });
    });
  }
  const invert = f >= PIANO && f < PIANO + 10 ? "invert(1) grayscale(1) contrast(1.6)" : undefined;

  return (
    <div style={{ position: "absolute", inset: 0, background: "#000", overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          transform: `translate(${sh.x}px, ${sh.y}px) scale(${punch})`,
          opacity: f < PIANO ? 0 : 1,
          filter: invert ?? (pianoMode ? "saturate(0.6) brightness(0.75)" : undefined),
        }}
      >
        <CWStage
          manifest={MANIFEST}
          origin={ZGC}
          hour={18}
          spreadMin={spread}
          frontEdge={1}
          customPaths={
            pianoMode && f >= L4
              ? [{ id: "line", coords: [ZGC.wgs as XY, PKX.wgs as XY], color: "#F8FAFC", width: 3, opacity: 0.9, dash: [12, 10], progress: snap((f - L4) / 20) }]
              : []
          }
          straightCompare={f >= REVEAL ? { from: LF.wgs as XY, to: PKX.wgs as XY, progress: snap((f - REVEAL - 6) / 16), opacity: 1, label: `还差 ${A.langfa_to_pkx_km} km` } : null}
          ringHighlights={{ ring4: pianoMode ? 0.2 : 0.4, ring5: pianoMode ? 0.25 : 0.75 }}
          pins={pins}
          cameraScale={camShot.scale}
          cameraPitch={camShot.pitch}
          cameraYaw={camShot.yaw}
          cameraPan={camShot.pan}
          timeSec={(f - START) / 30}
          launchAtSec={(BOOM - START) / 30}
          hud="none"
          horizonHaze
        />
      </div>

      <Letterbox amount={pianoMode ? clamp((f - PIANO) / 10, 0, 1) : 1 - snap((f - BOOM) / 8)} />

      {/* 钢琴段逐拍打字 */}
      {pianoMode &&
        LINES.map(([at, t], i) => {
          const next = i < LINES.length - 1 ? LINES[i + 1][0] : READY;
          return (
            <div key={i} style={{ position: "absolute", left: 110, top: 480, zIndex: 94, whiteSpace: "nowrap" }}>
              <TypeText f={f} at={at} out={next - 6} text={t} rate={2} style={{ fontSize: 56, lineHeight: 1.35, fontWeight: 900, color: C.white, textShadow: "0 4px 20px #000" }} />
            </div>
          );
        })}
      <Slam f={f} at={PIANO} out={L1 - 4} size={200} color="#FFFFFF" glow="#FFFFFF" rgb={30} z={95}>
        处刑时刻
      </Slam>
      <Slam f={f} at={READY} out={BOOM} size={130} glow={C.gold} align="left" x={14} y={-40} z={95} outMode="cut">
        同时出发。
      </Slam>

      <Flight f={f} />
      {/* 你的计时 */}
      {f >= BOOM && f < PUNCH && (
        <div style={{ position: "absolute", right: 90, top: 70, zIndex: 62, fontFamily: FONT, textAlign: "right" }}>
          <div style={{ fontSize: 34, fontWeight: 800, color: C.dim }}>你 · 18:00 出发</div>
          <div style={{ ...NUMSTYLE, fontSize: 130, fontWeight: 900, lineHeight: 1, color: f >= LAND ? C.red : C.white, textShadow: `0 0 30px ${C.red}` }}>
            {Math.floor(spread)}
            <span style={{ fontSize: 56 }}> 分</span>
          </div>
        </div>
      )}
      <SpeedLines f={f} opacity={hitEnv(f, [BOOM], 18, 60) * 0.9} />
      <Line f={f} at={BOOM + 20} out={N1 - 4} y={900} size={42} color={TOY.text}>
        红色的圈 = 你 18:00 从中关村出发，到现在为止能开到的地方
      </Line>
      <Chat f={f} />

      {f >= PUNCH && <div style={{ position: "absolute", inset: 0, zIndex: 64, background: `rgba(0,0,0,${0.5 * clamp((f - PUNCH) / 4, 0, 1)})` }} />}
      <Slam f={f} at={PUNCH} size={110} glow={C.red} z={70} rgb={26}>
        朋友落地了，你还在南五环。
      </Slam>

      <Shockwave f={f} at={BOOM} color={C.gold} />
      <Flash f={f} hits={[BOOM]} max={0.9} />
      <Flash f={f} hits={[LAND]} color="#BBF7D0" max={0.35} />
      <Grain f={f} amount={pianoMode ? 0.12 : 0.07} />
    </div>
  );
};
