import React from "react";
import { useCurrentFrame } from "remotion";
import { MANIFEST, originById } from "../ep01/data";
import { areaAt } from "../ep01/fields";
import { clamp } from "../ep01/geo";
import { CWStage } from "./CWStage";
import { beatsIn, bt, db, hitEnv, shake, FONT } from "./beat";
import { camTrack, easeInOutCubic, focusPan, snap, type Cam } from "./cam";
import { C, Flash, Grain, NUMSTYLE, Shockwave, Slam, numFmt } from "./fx";
import { endAt, type Cue } from "./sfx";

const START = 466;
const XIDAN = originById("xidan");
const A3 = XIDAN.areas_24[3][5];
const A17 = XIDAN.areas_24[17][5];
const BJ_AREA = 16410; // 北京市行政区域面积 km²（北京市统计局）
const WORST17 = MANIFEST.origins.filter(
  (o) => o.areas_24.reduce((best, a, h) => (a[5] < o.areas_24[best][5] ? h : best), 0) === 17
);

const TITLE = db(466);
const SUB = db(519);
const SPREAD = db(573);
const FREEZE = db(679);
const LAPSE = beatsIn(bt(719), db(891)); // 13 拍：04:00 → 16:00
const H17 = db(891);
const RATIO = db(945);
const TWIST = db(998);
const DOTS = db(1051);
const OUT = db(1104);
const END = db(1157);
const RUSH8 = LAPSE[4]; // 08:00

export const p2Cues: Cue[] = (() => {
  const c: Cue[] = [];
  c.push({ at: TITLE, s: "sub_boom", v: 0.9 }, { at: TITLE, s: "shockwave", v: 0.8 });
  c.push({ at: SUB, s: "hit", v: 0.55 });
  c.push({ at: SPREAD, s: "whoosh_l", v: 0.6 }, { at: SPREAD, s: "hit", v: 0.5 });
  c.push({ at: FREEZE, s: "metal_impact", v: 0.75 });
  LAPSE.forEach((f, i) => {
    const h = 4 + i;
    const ratio = XIDAN.areas_24[h][5] / A3;
    c.push({ at: f, s: "tick_hi", v: 0.55, rate: 0.7 + ratio * 0.9 });
  });
  c.push({ at: RUSH8, s: "glitch", v: 0.45 });
  c.push(endAt(H17, "riser_1bar", 0.45));
  c.push({ at: H17, s: "metal_impact", v: 0.95 }, { at: H17, s: "sub_boom", v: 0.8 }, { at: H17, s: "glitch", v: 0.5 });
  c.push({ at: RATIO, s: "hit", v: 0.8 }, { at: RATIO, s: "whoosh_s", v: 0.5 });
  c.push({ at: TWIST, s: "glitch", v: 0.55 }, { at: TWIST + 10, s: "strike", v: 0.8 }, { at: TWIST + 20, s: "stamp", v: 0.8 });
  for (let i = 0; i < 30; i++) c.push({ at: DOTS + 2 + i, s: "tick_lo", v: 0.25, rate: i < 29 ? 1 : 0.6 });
  c.push({ at: OUT, s: "whoosh_l", v: 0.6 }, endAt(END, "reverse_suck", 0.55));
  return c;
})();

/** 当前小时（拍点跳变，4 帧内急速过渡） */
function hourAt(f: number): number {
  if (f < LAPSE[0]) return 3;
  if (f >= H17) return 17;
  let h = 3;
  LAPSE.forEach((b, i) => {
    if (f >= b) h = 3 + i + snap((f - b) / 4);
  });
  if (f >= H17 - 4) h = 16 + snap((f - (H17 - 4)) / 4);
  return h;
}

export const P2Breath: React.FC = () => {
  const f = useCurrentFrame() + START;

  const hour = hourAt(f);
  const spreadMin = f < SPREAD ? 0 : 60 * clamp(easeInOutCubic((f - SPREAD) / (FREEZE - SPREAD - 6)), 0, 1);

  /* 镜头 */
  const wide: Cam = { scale: 1.02, pitch: 18, yaw: 0, pan: focusPan(XIDAN, XIDAN.wgs, 1.02, [0, 30]) };
  const close: Cam = { scale: 2.7, pitch: 40, yaw: -8, pan: focusPan(XIDAN, XIDAN.wgs, 2.7, [0, 80]) };
  const lapseEnd: Cam = { scale: 1.25, pitch: 24, yaw: 4, pan: focusPan(XIDAN, XIDAN.wgs, 1.25, [0, 40]) };
  const tiny: Cam = { scale: 2.8, pitch: 34, yaw: 8, pan: focusPan(XIDAN, XIDAN.wgs, 2.8, [0, 70]) };
  const cam = camTrack(f, [
    { f: TITLE, cam: { ...wide, scale: 0.98, pitch: 8 } },
    { f: SPREAD, cam: close, ease: snap },
    { f: FREEZE - 4, cam: wide },
    { f: LAPSE[0], cam: wide },
    { f: H17 - 2, cam: lapseEnd },
    { f: RATIO, cam: lapseEnd },
    { f: RATIO + 9, cam: tiny, ease: snap },
    { f: TWIST, cam: { ...tiny, scale: 3.0 } },
  ]);
  const beatPunch = hitEnv(f, LAPSE, 4) * 0.025 + hitEnv(f, [TITLE, FREEZE, H17, RATIO], 5) * 0.06;

  const area = f < SPREAD ? 0 : f < FREEZE ? areaAt(XIDAN, 3, spreadMin) : XIDAN.areas_24[Math.round(hour)][5];
  const areaShown = f >= LAPSE[0] ? areaAt(XIDAN, hour, 60) : area;
  const rushTint = clamp((hour - 3) / 14, 0, 1);
  const hh = Math.floor(hour + 0.001);

  const sh = shake(f, [
    { at: TITLE, amp: 22 },
    { at: H17, amp: 26 },
    { at: RUSH8, amp: 8 },
    { at: RATIO, amp: 10 },
  ]);

  const mapDim = f >= TWIST ? 0.25 : 1;
  const out = clamp((f - OUT) / (END - OUT), 0, 1);

  /* 小时环 + 面积 HUD（仅在 03:00 之后） */
  const hud = f >= SPREAD && f < TWIST;
  const accent = hour < 6.5 ? C.cyan : hour < 10 ? C.red : hour < 15.5 ? C.orange : C.red;

  return (
    <div style={{ position: "absolute", inset: 0, background: C.bg, overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          transform: `translate(${sh.x}px, ${sh.y}px) scale(${(1 + beatPunch) * (1 - out * 0.3)})`,
          opacity: mapDim * (1 - out),
          filter: hitEnv(f, [H17], 3) > 0.2 ? "contrast(1.5) saturate(1.8)" : undefined,
        }}
      >
        <CWStage
          manifest={MANIFEST}
          origin={XIDAN}
          hour={hour}
          spreadMin={spreadMin}
          frontEdge={1}
          refHour={f >= H17 ? 3 : null}
          refOpacity={f >= H17 ? 0.55 : 0}
          ringHighlights={{ ring2: 0.25, ring3: 0.25, ring4: 0.3, ring5: 0.35 }}
          cameraScale={cam.scale}
          cameraPitch={cam.pitch}
          cameraYaw={cam.yaw}
          cameraPan={cam.pan}
          timeSec={(f - START) / 30}
          launchAtSec={(SPREAD - START) / 30}
          hud="none"
          horizonHaze
        />
      </div>

      {/* 08:00 早高峰：屏幕边缘红闪 */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 40,
          pointerEvents: "none",
          boxShadow: `inset 0 0 ${180}px ${40}px rgba(251,59,92,${(hitEnv(f, [RUSH8], 10, 40) * 0.8).toFixed(2)})`,
        }}
      />
      {f >= RUSH8 && f < RUSH8 + 30 && (
        <Slam f={f} at={RUSH8} out={RUSH8 + 22} size={70} y={-300} color={C.red} rgb={10} from={1.3}>
          早高峰
        </Slam>
      )}

      {/* 片名 */}
      <Shockwave f={f} at={TITLE} color={C.gold} />
      <Slam f={f} at={TITLE} out={SPREAD - 4} size={190} glow={C.gold} y={f >= SUB ? -60 * snap((f - SUB) / 8) : 0} rgb={24}>
        北京通勤大作战
      </Slam>
      <Slam f={f} at={SUB} out={SPREAD - 4} size={44} y={80} color={C.gold} rgb={0} from={1.15} weight={800} letter={0.12}>
        30 个地点 × 24 小时 · 模型推演
      </Slam>

      {/* 03:00 出发字 */}
      <Slam f={f} at={SPREAD} out={FREEZE - 6} size={64} y={-330} rgb={0} from={1.2}>
        凌晨 3 点，从西单出发
      </Slam>
      <Slam f={f} at={FREEZE} out={LAPSE[0] - 2} size={60} y={-330} color={C.cyan} rgb={0} from={1.2} weight={800}>
        {`一小时可达 ≈ 北京市面积的 ${Math.round((A3 / BJ_AREA) * 100)}%`}
      </Slam>

      {/* HUD：左下面积 + 右上时钟 */}
      {hud && (
        <>
          <div style={{ position: "absolute", left: 90, bottom: 120, zIndex: 60, fontFamily: FONT }}>
            <div style={{ fontSize: 32, fontWeight: 800, color: C.dim, letterSpacing: "0.1em" }}>西单 · 1 小时驾车可达</div>
            <div
              style={{
                ...NUMSTYLE,
                fontSize: 150 + hitEnv(f, [FREEZE, H17], 5) * 40,
                fontWeight: 900,
                lineHeight: 1,
                color: C.white,
                textShadow: `0 0 40px ${accent}aa, 0 8px 30px #000`,
              }}
            >
              {numFmt(areaShown)}
              <span style={{ fontSize: 70, color: accent, marginLeft: 12 }}>km²</span>
            </div>
          </div>
          <div style={{ position: "absolute", right: 90, top: 70, zIndex: 60, fontFamily: FONT, textAlign: "right" }}>
            <div
              style={{
                ...NUMSTYLE,
                fontSize: 128 + hitEnv(f, LAPSE, 3) * 14,
                fontWeight: 900,
                color: accent,
                lineHeight: 1,
                textShadow: `0 0 30px ${accent}`,
              }}
            >
              {String(hh).padStart(2, "0")}:00
            </div>
            {/* 24h 进度刻度 */}
            <div style={{ display: "flex", gap: 5, justifyContent: "flex-end", marginTop: 14 }}>
              {Array.from({ length: 24 }, (_, i) => (
                <div
                  key={i}
                  style={{
                    width: 10,
                    height: i === hh ? 30 : 16,
                    background: i <= hh && i >= 3 ? accent : "rgba(255,255,255,0.18)",
                    borderRadius: 2,
                    alignSelf: "flex-end",
                  }}
                />
              ))}
            </div>
          </div>
        </>
      )}

      {/* 17:00 砸屏 */}
      <Slam f={f} at={H17} out={RATIO - 2} size={210} glow={C.red} y={-200} rgb={30} outMode="cut">
        {`${numFmt(A17)} km²`}
      </Slam>
      <Slam f={f} at={RATIO} out={TWIST - 4} size={200} glow={C.red} y={-230} rgb={22}>
        {`只剩 1 / ${Math.round(A3 / A17)}`}
      </Slam>
      <Slam f={f} at={RATIO + 6} out={TWIST - 4} size={44} y={-90} color={C.dim} rgb={0} from={1.1} weight={800}>
        {`凌晨 3 点 ${numFmt(A3)} km²  →  下午 5 点 ${numFmt(A17)} km²`}
      </Slam>

      {/* 反转：最堵的不是 6 点，是 5 点 */}
      {f >= TWIST && f < DOTS && (
        <div style={{ position: "absolute", inset: 0, zIndex: 70, fontFamily: FONT }}>
          <div style={{ position: "absolute", left: 0, right: 0, top: 250, display: "flex", justifyContent: "center", gap: 120 }}>
            <div style={{ ...NUMSTYLE, position: "relative", fontSize: 180, fontWeight: 900, color: "rgba(248,250,252,0.55)" }}>
              18:00
              <div
                style={{
                  position: "absolute",
                  left: -20,
                  top: "52%",
                  height: 16,
                  width: `${snap((f - TWIST - 10) / 6) * 110}%`,
                  background: C.red,
                  transform: "rotate(-8deg)",
                  boxShadow: `0 0 20px ${C.red}`,
                }}
              />
            </div>
            {f >= TWIST + 20 && (
              <div
                style={{
                  ...NUMSTYLE,
                  fontSize: 180,
                  fontWeight: 900,
                  color: C.red,
                  textShadow: `0 0 50px ${C.red}`,
                  transform: `scale(${1.6 - 0.6 * snap((f - TWIST - 20) / 6)})`,
                }}
              >
                17:00
              </div>
            )}
          </div>
          <Slam f={f} at={TWIST + 26} size={96} y={150}>
            最堵的不是 6 点，是 5 点。
          </Slam>
          <div style={{ position: "absolute", left: 0, right: 0, top: 800, textAlign: "center", fontSize: 30, fontWeight: 700, color: C.dim }}>
            以「1 小时驾车可达面积」衡量 · 模型推演
          </div>
        </div>
      )}

      {/* 30 个地点点阵 */}
      {f >= DOTS && (
        <div style={{ position: "absolute", inset: 0, zIndex: 70, fontFamily: FONT, opacity: 1 - out }}>
          <div
            style={{
              position: "absolute",
              left: 360,
              right: 360,
              top: 220,
              display: "grid",
              gridTemplateColumns: "repeat(6, 1fr)",
              gap: "22px 18px",
              transform: `scale(${1 + out * 0.6})`,
            }}
          >
            {MANIFEST.origins.map((o, i) => {
              const on = f >= DOTS + 2 + i;
              const worst = WORST17.includes(o);
              return (
                <div
                  key={o.id}
                  style={{
                    height: 70,
                    borderRadius: 10,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 26,
                    fontWeight: 800,
                    color: on ? "#fff" : "rgba(255,255,255,0.25)",
                    background: on ? (worst ? "rgba(251,59,92,0.85)" : "rgba(148,163,184,0.35)") : "rgba(255,255,255,0.05)",
                    boxShadow: on && worst ? `0 0 18px ${C.red}` : undefined,
                    transform: `scale(${on ? 1 + hitEnv(f, [DOTS + 2 + i], 3) * 0.25 : 0.85})`,
                  }}
                >
                  {o.name.replace(" CBD", "").replace("首都机场 ", "")}
                </div>
              );
            })}
          </div>
          <Slam f={f} at={DOTS + 34} size={60} y={400} rgb={0} from={1.2}>
            {`30 个地点里，${WORST17.length} 个在下午 5 点跌到最低`}
          </Slam>
        </div>
      )}

      <Flash f={f} hits={[TITLE]} max={0.9} />
      <Flash f={f} hits={[H17]} color="#FF2A55" max={0.4} />
      <Grain f={f} />
    </div>
  );
};
