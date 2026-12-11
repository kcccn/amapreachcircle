import React from "react";
import { useCurrentFrame } from "remotion";
import { MANIFEST, originById } from "../ep01/data";
import { clamp } from "../ep01/geo";
import { CWStage, type MapPin } from "./CWStage";
import { beatsIn, db, hitEnv, shake, FONT } from "./beat";
import { camTrack, focusPan, snap, type Cam } from "./cam";
import { C, ChapterCard, Flash, Grain, NUMSTYLE, Shockwave, Slam, numFmt } from "./fx";
import { endAt, type Cue } from "./sfx";
import derived from "./derived.json";

type XY = [number, number];
const START = 2327;
const ZGC = originById("zgc");
const TZ = originById("tongzhou");
const D = derived.dinner;
const MEET = D.h18.first_meet_wgs as XY;

const CARD = db(2327);
const PREVIEW = db(2380);
const RUSH = db(2433);
const DETOUR = db(2593);
const HIT = db(2752);
const WIDE = db(2858);
const VERDICT = db(2912);
const FADE = db(2965);
const END = 2997;

const RUN0 = RUSH + 6;

function spreadAt(f: number) {
  if (f < PREVIEW) return 0;
  if (f < RUSH) return D.h03.first_meet_min * 1.25 * clamp(snap((f - PREVIEW) / 36), 0, 1);
  if (f < RUN0) return 0;
  if (f < HIT) return D.h18.first_meet_min * ((f - RUN0) / (HIT - RUN0));
  return D.h18.first_meet_min + (60 - D.h18.first_meet_min) * clamp((f - HIT) / (WIDE - HIT), 0, 1);
}

export const p4bCues: Cue[] = (() => {
  const c: Cue[] = [{ at: CARD, s: "sub_boom", v: 0.8 }, { at: CARD, s: "glitch", v: 0.4 }];
  c.push({ at: PREVIEW, s: "whoosh_s", v: 0.6 }, { at: PREVIEW + 26, s: "spark", v: 0.45 });
  c.push(endAt(RUSH, "reverse_suck", 0.6), { at: RUSH, s: "glitch", v: 0.6 }, { at: RUSH, s: "hit", v: 0.7 });
  beatsIn(RUSH + 1, HIT).forEach((f, i) => c.push({ at: f, s: "tick_lo", v: 0.2, rate: 0.9 + i * 0.02 }));
  c.push({ at: DETOUR, s: "whoosh_s", v: 0.5 });
  c.push(endAt(HIT, "riser_2bar", 0.5));
  c.push({ at: HIT, s: "spark", v: 0.95 }, { at: HIT, s: "sub_boom", v: 0.8 }, { at: HIT, s: "shockwave", v: 0.6 });
  c.push({ at: WIDE, s: "whoosh_l", v: 0.55 });
  for (let i = 0; i < 10; i++) c.push({ at: WIDE + 6 + i, s: "tick_hi", v: 0.25 });
  c.push({ at: VERDICT, s: "stamp", v: 0.9 });
  return c;
})();

export const P4bDinner: React.FC = () => {
  const f = useCurrentFrame() + START;
  const spread = spreadAt(f);
  const hour = f < RUSH ? 3 : 18;
  const mid: XY = [(ZGC.wgs[0] + TZ.wgs[0]) / 2, (ZGC.wgs[1] + TZ.wgs[1]) / 2];

  const wide: Cam = { scale: 1.6, pitch: 24, yaw: 0, pan: focusPan(ZGC, mid, 1.6, [0, 60]) };
  const low: Cam = { scale: 2.0, pitch: 36, yaw: -4, pan: focusPan(ZGC, [mid[0], mid[1] + 0.02], 2.0, [0, 120]) };
  const crash: Cam = { scale: 3.1, pitch: 40, yaw: -8, pan: focusPan(ZGC, MEET, 3.1, [0, 90]) };
  const after: Cam = { scale: 1.55, pitch: 22, yaw: 0, pan: focusPan(ZGC, mid, 1.55, [0, 40]) };
  const cam = camTrack(f, [
    { f: PREVIEW, cam: { ...wide, scale: 1.3, pitch: 14 } },
    { f: PREVIEW + 10, cam: wide, ease: snap },
    { f: RUSH, cam: wide },
    { f: RUSH + 8, cam: { ...wide, scale: 1.75 }, ease: snap },
    { f: HIT - 30, cam: low },
    { f: HIT - 2, cam: { ...low, scale: 2.2 } },
    { f: HIT + 6, cam: crash, ease: snap },
    { f: WIDE - 2, cam: { ...crash, scale: 3.25 } },
    { f: WIDE + 14, cam: after, ease: snap },
  ]);
  const punch = 1 + hitEnv(f, [PREVIEW, RUSH, HIT, WIDE, VERDICT], 5) * 0.05;
  const sh = shake(f, [
    { at: HIT, amp: 30 },
    { at: RUSH, amp: 14 },
    { at: VERDICT, amp: 8 },
  ]);
  const met = f >= HIT || (f >= PREVIEW + 26 && f < RUSH);
  const fade = clamp((f - FADE) / (END - FADE), 0, 1);

  const pins: MapPin[] = [];
  if (f >= HIT) pins.push({ id: "meet", at: MEET, label: "奥森—望京一带", progress: clamp((f - HIT - 4) / 10, 0, 1), color: C.gold, labelSide: "right" });
  const rushFilter = f >= RUSH && f < RUSH + 5 ? "invert(1) hue-rotate(180deg)" : hitEnv(f, [HIT], 3) > 0.3 ? "contrast(1.5) saturate(1.8)" : undefined;

  return (
    <div style={{ position: "absolute", inset: 0, background: C.bg, overflow: "hidden" }}>
      <div style={{ position: "absolute", inset: 0, transform: `translate(${sh.x}px, ${sh.y}px) scale(${punch})`, filter: rushFilter, opacity: 1 - fade }}>
        <CWStage
          manifest={MANIFEST}
          origin={ZGC}
          hour={hour}
          spreadMin={spread}
          mainTintRgb={[56, 189, 248]}
          frontEdge={1}
          extraOrigins={[{ origin: TZ, hour, spreadMin: spread, opacity: 0.95, tintRgb: [251, 146, 60] }]}
          overlapGlow={met ? { opacity: 1, rgb: [255, 200, 60] } : null}
          ringHighlights={{ ring4: f >= RUSH ? 0.55 : 0.2, ring5: 0.3, ring3: 0.25, ring2: 0.25 }}
          pins={pins}
          cameraScale={cam.scale}
          cameraPitch={cam.pitch}
          cameraYaw={cam.yaw}
          cameraPan={cam.pan}
          timeSec={(f - START) / 30}
          launchAtSec={((f < RUSH ? PREVIEW : RUN0) - START) / 30}
          hud="none"
          horizonHaze
        />
      </div>

      {/* HUD：时钟 + 两边计时 */}
      {f >= PREVIEW && f < FADE && (
        <div style={{ position: "absolute", right: 90, top: 70, zIndex: 60, fontFamily: FONT, textAlign: "right" }}>
          <div style={{ ...NUMSTYLE, fontSize: 96, fontWeight: 900, lineHeight: 1, color: f < RUSH ? C.cyan : C.red, textShadow: `0 0 26px ${f < RUSH ? C.cyan : C.red}` }}>
            {f < RUSH ? "03:00" : "18:00"}
          </div>
          <div style={{ ...NUMSTYLE, fontSize: 56, fontWeight: 900, color: C.white }}>
            出发 {Math.floor(spread)}
            <span style={{ fontSize: 34, color: C.dim }}> 分</span>
          </div>
        </div>
      )}
      {f >= PREVIEW && f < HIT && (
        <div style={{ position: "absolute", left: 90, top: 80, zIndex: 60, fontFamily: FONT, fontSize: 44, fontWeight: 900 }}>
          <span style={{ color: C.cyan }}>● 中关村</span>
          <span style={{ color: C.dim, margin: "0 18px" }}>×</span>
          <span style={{ color: C.orange }}>● 通州北苑</span>
        </div>
      )}

      <Slam f={f} at={PREVIEW + 26} out={RUSH - 2} size={84} y={330} glow={C.cyan} outMode="cut">
        {`凌晨：${D.h03.first_meet_min} 分钟就能碰头`}
      </Slam>
      <Slam f={f} at={RUSH + 4} out={DETOUR - 4} size={84} y={330} glow={C.red}>
        傍晚 6 点，再来一次
      </Slam>
      <Slam f={f} at={DETOUR} out={HIT - 6} size={64} y={340} rgb={0} from={1.2}>
        中路被堵死，两边只能往北绕……
      </Slam>

      {/* 碰撞 */}
      <Shockwave f={f} at={HIT} color={C.gold} />
      <Slam f={f} at={HIT} out={WIDE - 2} size={170} glow={C.gold} color="#FFF3C4" y={-260} rgb={30}>
        {`${D.h18.first_meet_min} 分钟`}
      </Slam>
      <Slam f={f} at={HIT + 8} out={WIDE - 2} size={64} y={-120} color={C.gold} rgb={0} from={1.2}>
        首次碰头
      </Slam>

      {/* 共同可达面积 */}
      {f >= WIDE && f < FADE + 8 && (
        <div style={{ position: "absolute", left: 90, bottom: 130, zIndex: 60, fontFamily: FONT }}>
          <div style={{ fontSize: 34, fontWeight: 800, color: C.dim }}>两人 1 小时都能到的地方</div>
          <div style={{ ...NUMSTYLE, fontSize: 150, fontWeight: 900, lineHeight: 1, color: C.gold, textShadow: `0 0 40px ${C.gold}` }}>
            {numFmt(D.h18.overlap_km2 * snap((f - WIDE - 6) / 12))}
            <span style={{ fontSize: 64 }}> km²</span>
          </div>
          <div style={{ ...NUMSTYLE, fontSize: 40, fontWeight: 800, color: C.white, opacity: clamp((f - WIDE - 18) / 6, 0, 1) }}>
            {`凌晨 ${numFmt(D.h03.overlap_km2)} km² → 缩水 ${((1 - D.h18.overlap_km2 / D.h03.overlap_km2) * 100).toFixed(1)}%`}
          </div>
        </div>
      )}
      <Slam f={f} at={VERDICT} out={FADE + 10} size={120} y={-300} glow={C.gold}>
        约饭，请定在望京。
      </Slam>

      <ChapterCard f={f} at={CARD} out={PREVIEW} no="03" title="跨城约饭" sub="中关村 × 通州北苑 · 同时出发" color={C.cyan} />
      <Flash f={f} hits={[HIT]} color="#FFE8A3" max={0.75} />
      <Flash f={f} hits={[PREVIEW]} max={0.2} />
      <Grain f={f} />
    </div>
  );
};
