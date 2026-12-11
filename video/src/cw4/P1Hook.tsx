import React from "react";
import { useCurrentFrame } from "remotion";
import { originById, MANIFEST } from "../ep01/data";
import { clamp, projectX, projectY, viewForOrigin } from "../ep01/geo";
import { CWStage, type CustomMapPath, type MapPin } from "./CWStage";
import { bt, db, hitEnv, shake, FONT } from "./beat";
import { camTrack, focusPan, snap, type Cam } from "./cam";
import { overscanScale } from "../ep01/geo3d";
import { C, Flash, Grain, NUMSTYLE, Slam, SpeedLines, TypeText } from "./fx";
import { endAt, type Cue } from "./sfx";

type XY = [number, number];
const XIDAN = originById("xidan");
const BJS = originById("bjs");
const BJW = originById("bjw");
const WFJ = originById("wfj");
const GUOMAO = originById("guomao");
const JRJ = originById("jrj");
const ZGC = originById("zgc");

const km = (a: XY, b: XY) => Math.hypot((a[0] - b[0]) * 85.4, (a[1] - b[1]) * 111.2);
const mid = (a: XY, b: XY): XY => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const V = viewForOrigin(XIDAN);
const pxDist = (a: XY, b: XY) => Math.hypot(projectX(V, a[0]) - projectX(V, b[0]), projectY(V, a[1]) - projectY(V, b[1]));

/* ---- 数据（全部取自 manifest） ---- */
const T = (from: typeof BJS, to: typeof BJS, h: number) => from.to_landmarks[to.id][h] as number;
const HOOK = { km: km(BJS.wgs, BJW.wgs), t3: T(BJS, BJW, 3), t8: T(BJS, BJW, 8), t17: T(BJS, BJW, 17) };
const KMH17 = (HOOK.km / HOOK.t17) * 60;
const PAIRS = [
  { a: WFJ, b: GUOMAO, an: "王府井", bn: "国贸" },
  { a: XIDAN, b: GUOMAO, an: "西单", bn: "国贸" },
  { a: JRJ, b: ZGC, an: "金融街", bn: "中关村" },
].map((p) => ({ ...p, km: km(p.a.wgs, p.b.wgs), t3: T(p.a, p.b, 3), t17: T(p.a, p.b, 17) }));

/* ---- 时间锚点（全部是强拍 / 拍点） ---- */
const S1 = db(41); // 凌晨 3 点
const S2 = db(94); // 早 8 点
const S3 = db(147); // 下午 5 点
const S4 = db(200); // 开车 ≈ 快走
const M = [db(254), bt(280), db(307)]; // 三组蒙太奇
const M4 = bt(333); // 三个倍数并排
const NOT = db(360); // 这不是个例
const IMP = db(413); // 塌缩
const END = db(466);

const scaleFor = (a: XY, b: XY, px: number) => px / Math.max(1, pxDist(a, b));
/** 两点水平居中构图：自动算 yaw 让两点连线水平（a 在左），并放在屏幕 y≈cy 处 */
const camOn = (a: XY, b: XY, px = 760, pitch = 16, cy = 560): Cam => {
  let ang = (Math.atan2(projectY(V, b[1]) - projectY(V, a[1]), projectX(V, b[0]) - projectX(V, a[0])) * 180) / Math.PI;
  if (ang > 90) ang -= 180;
  if (ang < -90) ang += 180;
  const s = scaleFor(a, b, px) / overscanScale(pitch, ang);
  return { scale: s, pitch, yaw: -ang, pan: focusPan(XIDAN, mid(a, b), s, [0, cy - 540]) };
};

export const p1Cues: Cue[] = (() => {
  const c: Cue[] = [];
  const title = "北京南站 → 北京西站";
  for (let i = 0; i < title.length; i++) if (title[i] !== " ") c.push({ at: 2 + i * 2, s: "key_type", v: 0.5 });
  c.push({ at: 8, s: "ping", v: 0.45 }, { at: 20, s: "ping", v: 0.45 }, { at: 27, s: "whoosh_s", v: 0.5 });
  c.push({ at: S1, s: "stopwatch", v: 0.8 }, { at: S1, s: "hit", v: 0.6 });
  for (let i = 0; i < 8; i++) c.push({ at: S2 + i, s: "tick_hi", v: 0.35 });
  c.push({ at: S2, s: "hit", v: 0.75 });
  for (let i = 0; i < 8; i++) c.push({ at: S3 + i, s: "tick_lo", v: 0.35 });
  c.push({ at: S3, s: "metal_impact", v: 0.85 }, { at: S3, s: "glitch", v: 0.5 });
  c.push({ at: S4, s: "hit", v: 0.7 }, { at: bt(214), s: "hit", v: 0.7 });
  M.forEach((m, i) => c.push({ at: m - 2, s: "swipe_blur", v: 0.55 }, { at: m, s: "hit", v: 0.55 + i * 0.1 }));
  c.push({ at: M4, s: "tick_hi", v: 0.5 }, { at: M4 + 4, s: "tick_hi", v: 0.5 }, { at: M4 + 8, s: "tick_hi", v: 0.5 });
  c.push({ at: NOT, s: "metal_impact", v: 0.7 });
  c.push(endAt(END, "riser_1bar", 0.6), endAt(END, "reverse_suck", 0.7));
  return c;
})();

/* 中央计时器 */
const Timer: React.FC<{ f: number }> = ({ f }) => {
  if (f < S1 || f >= S4) return null;
  const stage = f < S2 ? 0 : f < S3 ? 1 : 2;
  const labels = ["凌晨 3 点", "早上 8 点", "下午 5 点"];
  const cols = [C.cyan, C.orange, C.red];
  const vals = [HOOK.t3, HOOK.t8, HOOK.t17];
  const at = [S1, S2, S3][stage];
  const prev = stage === 0 ? 0 : vals[stage - 1];
  const roll = snap((f - at) / 9);
  const v = prev + (vals[stage] - prev) * roll;
  const pop = 1 + hitEnv(f, [S1, S2, S3], 4) * 0.12;
  const out = clamp((f - (S4 - 5)) / 5, 0, 1);
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 640,
        textAlign: "center",
        fontFamily: FONT,
        zIndex: 60,
        opacity: 1 - out,
        transform: `scale(${pop})`,
      }}
    >
      <div style={{ fontSize: 52, fontWeight: 800, color: cols[stage], letterSpacing: "0.12em", textShadow: `0 0 26px ${cols[stage]}` }}>
        {labels[stage]}
      </div>
      <div style={{ ...NUMSTYLE, fontSize: 230, fontWeight: 900, lineHeight: 1, color: C.white, textShadow: `0 0 50px ${cols[stage]}aa, 0 12px 40px #000` }}>
        {Math.round(v)}
        <span style={{ fontSize: 84, marginLeft: 18, color: cols[stage] }}>分钟</span>
      </div>
    </div>
  );
};

/* 开车 vs 快走 */
const SpeedCompare: React.FC<{ f: number }> = ({ f }) => {
  if (f < S4 || f >= M[0]) return null;
  const d = f - S4;
  const grow = (k: number) => snap((d - k) / 12);
  const W = 1000;
  const walk = 6;
  const scale = W / 7;
  const row = (label: string, sub: string, val: number, col: string, k: number) => (
    <div style={{ display: "flex", alignItems: "center", gap: 30, marginBottom: 34 }}>
      <div style={{ width: 300, textAlign: "right" }}>
        <div style={{ fontSize: 64, fontWeight: 900, color: C.white }}>{label}</div>
        <div style={{ fontSize: 28, fontWeight: 700, color: C.dim }}>{sub}</div>
      </div>
      <div style={{ width: val * scale * grow(k), height: 74, background: col, borderRadius: 6, boxShadow: `0 0 30px ${col}` }} />
      <div style={{ ...NUMSTYLE, fontSize: 64, fontWeight: 900, color: col, opacity: grow(k) }}>
        {(val * grow(k)).toFixed(1)}
        <span style={{ fontSize: 32 }}> km/h</span>
      </div>
    </div>
  );
  const out = clamp((f - (M[0] - 5)) / 5, 0, 1);
  return (
    <div style={{ position: "absolute", inset: 0, zIndex: 60, fontFamily: FONT, opacity: 1 - out, background: "rgba(5,7,13,0.72)" }}>
      <div style={{ position: "absolute", left: 160, top: 430 }}>
        {row("开车", "下午 5 点 · 南站→西站", KMH17, C.red, 0)}
        {row("快走", "成年人步速", walk, C.green, 14)}
      </div>
      <Slam f={f} at={bt(214)} size={130} y={-280} glow={C.red}>
        开车 ≈ 快走
      </Slam>
      <div style={{ position: "absolute", left: 0, right: 0, top: 760, textAlign: "center", fontSize: 30, fontWeight: 600, color: C.dim }}>
        按两站直线距离 ÷ 行车时间折算 · 模型推演
      </div>
    </div>
  );
};

/* 蒙太奇卡片 */
const PairCard: React.FC<{ f: number }> = ({ f }) => {
  if (f < M[0] || f >= NOT) return null;
  const idx = f < M[1] ? 0 : f < M[2] ? 1 : 2;
  const p = PAIRS[idx];
  const at = M[idx];
  const d = f - at;
  const showAll = f >= M4;
  if (showAll) {
    return (
      <div style={{ position: "absolute", left: 0, right: 0, top: 700, display: "flex", justifyContent: "center", gap: 90, zIndex: 60, fontFamily: FONT }}>
        {PAIRS.map((q, i) => {
          const k = snap((f - (M4 + i * 4)) / 6);
          return (
            <div key={i} style={{ textAlign: "center", opacity: k, transform: `scale(${1.5 - 0.5 * k})` }}>
              <div style={{ fontSize: 34, fontWeight: 800, color: C.dim }}>
                {q.an}→{q.bn}
              </div>
              <div style={{ ...NUMSTYLE, fontSize: 130, fontWeight: 900, color: C.red, textShadow: `0 0 30px ${C.red}` }}>
                ×{(q.t17 / q.t3).toFixed(1)}
              </div>
            </div>
          );
        })}
      </div>
    );
  }
  const k = snap(d / 6);
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: 640, textAlign: "center", zIndex: 60, fontFamily: FONT, opacity: k }}>
      <div style={{ fontSize: 60, fontWeight: 900, color: C.white }}>
        {p.an} → {p.bn}
        <span style={{ ...NUMSTYLE, fontSize: 44, color: C.dim, marginLeft: 24 }}>直线 {p.km.toFixed(1)} km</span>
      </div>
      <div style={{ ...NUMSTYLE, fontSize: 150, fontWeight: 900, lineHeight: 1.1, transform: `scale(${1.25 - 0.25 * k})` }}>
        <span style={{ color: C.cyan }}>{Math.round(p.t3)}</span>
        <span style={{ fontSize: 60, color: C.dim }}> 分 → </span>
        <span style={{ color: C.red, textShadow: `0 0 40px ${C.red}` }}>{Math.round(p.t17)}</span>
        <span style={{ fontSize: 60, color: C.dim }}> 分</span>
      </div>
      <div style={{ fontSize: 34, fontWeight: 700, color: C.dim }}>凌晨 3 点 → 下午 5 点</div>
    </div>
  );
};

export const P1Hook: React.FC = () => {
  const f = useCurrentFrame();

  /* 镜头：钩子段俯视两站 → 每个强拍 punch → 蒙太奇甩镜 */
  const camA = camOn(BJW.wgs, BJS.wgs, 900, 14);
  const camB = camOn(BJW.wgs, BJS.wgs, 980, 22);
  const pairCam = PAIRS.map((p) => camOn(p.a.wgs, p.b.wgs, 900, 18));
  let cam = camTrack(f, [
    { f: 0, cam: { ...camA, scale: camA.scale * 0.8, pitch: 4 } },
    { f: S1, cam: camA, ease: snap },
    { f: S4, cam: camB },
  ]);
  if (f >= M[0]) {
    const i = f < M[1] ? 0 : f < M[2] ? 1 : 2;
    const at = M[i];
    const fromC = i === 0 ? camB : pairCam[i - 1];
    cam = camTrack(f, [
      { f: at - 3, cam: fromC },
      { f: at + 5, cam: pairCam[i], ease: snap },
      { f: at + 40, cam: { ...pairCam[i], scale: pairCam[i].scale * 1.06 } },
    ]);
    if (f >= M4) cam = camTrack(f, [{ f: M4, cam: pairCam[2] }, { f: M4 + 8, cam: { ...camOn(XIDAN.wgs, GUOMAO.wgs, 1000, 20, 520) }, ease: snap }]);
  }
  const punch = 1 + hitEnv(f, [S1, S2, S3, S4, ...M, NOT], 5) * 0.05;

  /* 塌缩：IMP→END 内容缩到一个白点 */
  const imp = clamp((f - IMP) / (END - IMP), 0, 1);
  const impBright = 1 + imp * 3;

  const sh = shake(f, [
    { at: S3, amp: 18 },
    { at: NOT, amp: 12 },
    { at: S2, amp: 7 },
  ]);

  /* 路线光带：车的速度随时段变化（03 快 / 08 中 / 17 爬行） */
  const route = (a: XY, b: XY, id: string, speed: number, col: string): CustomMapPath => ({
    id,
    coords: [a, b],
    color: col,
    width: 5,
    opacity: 1,
    cometTailRatio: 0.35,
    flowPhase: ((f * speed) % 1.35),
  });
  const paths: CustomMapPath[] = [];
  const pins: MapPin[] = [];
  if (f < M[0]) {
    const sp = f < S2 ? 1 / 13 : f < S3 ? 1 / 46 : 1 / 57;
    const col = f < S1 ? C.white : f < S2 ? C.cyan : f < S3 ? C.orange : C.red;
    paths.push({ id: "base", coords: [BJS.wgs, BJW.wgs], color: "#E2E8F0", width: 2.5, opacity: 0.5, dash: [8, 8], progress: clamp((f - 24) / 14, 0, 1) });
    if (f >= S1) paths.push(route(BJS.wgs, BJW.wgs, "car", sp * 1.6, col));
    pins.push({ id: "bjs", at: BJS.wgs, label: "北京南站", progress: clamp((f - 8) / 10, 0, 1), color: C.gold, labelSide: "right" });
    pins.push({ id: "bjw", at: BJW.wgs, label: "北京西站", progress: clamp((f - 20) / 10, 0, 1), color: C.gold, labelSide: "left" });
  } else if (f < NOT) {
    PAIRS.forEach((p, i) => {
      const cur = f < M[1] ? 0 : f < M[2] ? 1 : 2;
      if (i !== cur && f < M4) return;
      if (f < M[i]) return;
      paths.push(route(p.a.wgs, p.b.wgs, `p${i}`, 1 / 40, C.red));
      pins.push({ id: `a${i}`, at: p.a.wgs, label: p.an, progress: clamp((f - M[i]) / 8, 0, 1), color: C.gold, labelSide: f >= M4 ? "top" : "left" });
      pins.push({ id: `b${i}`, at: p.b.wgs, label: p.bn, progress: clamp((f - M[i] - 3) / 8, 0, 1), color: C.gold, labelSide: f >= M4 ? "top" : "right" });
    });
  }

  return (
    <div style={{ position: "absolute", inset: 0, background: C.bg, overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          transform: `translate(${sh.x}px, ${sh.y}px) scale(${punch})`,
          clipPath: imp > 0 ? `circle(${(1 - Math.pow(imp, 1.8)) * 1150 + 6}px at 50% 50%)` : undefined,
          filter: imp > 0 ? `brightness(${impBright})` : f >= S3 && f < S3 + 8 ? "contrast(1.4) saturate(1.6)" : undefined,
          overflow: "hidden",
        }}
      >
        <CWStage
          manifest={MANIFEST}
          origin={XIDAN}
          hour={3}
          spreadMin={0}
          mainOpacity={0}
          customPaths={paths}
          pins={pins}
          ringHighlights={{ ring2: 0.35, ring3: 0.3, ring4: 0.25 }}
          cameraScale={cam.scale}
          cameraPitch={cam.pitch}
          cameraYaw={cam.yaw}
          cameraPan={cam.pan}
          timeSec={f / 30}
          hud="none"
          horizonHaze
        />

        {/* 标题打字机 */}
        <div style={{ position: "absolute", left: 96, top: 80, zIndex: 60 }}>
          {f < S4 + 4 && (
            <>
              <TypeText f={f} at={2} text="北京南站 → 北京西站" style={{ fontSize: 72, fontWeight: 900, color: C.white, textShadow: "0 6px 30px #000" }} />
              {f >= 30 && (
                <div style={{ ...NUMSTYLE, fontFamily: FONT, fontSize: 44, fontWeight: 800, color: C.gold, marginTop: 6, opacity: clamp((f - 30) / 6, 0, 1) }}>
                  直线 {HOOK.km.toFixed(1)} km · 开车要多久？
                </div>
              )}
            </>
          )}
        </div>

        <Timer f={f} />
        <SpeedCompare f={f} />
        <PairCard f={f} />
        <Slam f={f} at={NOT} out={IMP} size={130} glow={C.red}>
          这不是个例。
        </Slam>
        <SpeedLines f={f} opacity={hitEnv(f, M, 6) * 0.8} />
        {imp > 0 && <div style={{ position: "absolute", inset: 0, background: "#fff", opacity: Math.pow(imp, 1.6), zIndex: 91 }} />}
        <Flash f={f} hits={[S3]} color="#FF2A55" max={0.35} />
        <Flash f={f} hits={M} max={0.25} />
      </div>
      {/* 塌缩成的白点 */}
      {imp > 0.75 && (
        <div
          style={{
            position: "absolute",
            left: 960 - 10,
            top: 540 - 10,
            width: 20,
            height: 20,
            borderRadius: 10,
            background: "#fff",
            boxShadow: `0 0 ${40 + imp * 80}px ${10 + imp * 30}px rgba(255,255,255,0.9)`,
            zIndex: 92,
          }}
        />
      )}
      <Grain f={f} />
    </div>
  );
};
