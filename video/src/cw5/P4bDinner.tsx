import React from "react";
import { useCurrentFrame } from "remotion";
import { MANIFEST, originById } from "../ep01/data";
import { clamp } from "../ep01/geo";
import { CWStage, type MapPin } from "../cw4/CWStage";
import { hitEnv, shake, FONT } from "../cw4/beat";
import { camTrack, focusPan, snap, type Cam } from "../cw4/cam";
import { C, Flash, Grain, NUMSTYLE, Shockwave, Slam } from "../cw4/fx";
import { endAt, type Cue } from "../cw4/sfx";
import derived from "../cw4/derived.json";
import { beatsIn, bt, db } from "./beat5";
import { LevelCard, Line, TOY, ToyTopBar } from "./toy";

type XY = [number, number];
const START = 2333;
const ZGC = originById("zgc");
const TZ = originById("tongzhou");
const D = derived.dinner;
const MEET = D.h18.first_meet_wgs as XY;

const CARD = db(2333);
const PREVIEW = db(2386);
const RUSH = db(2440);
const STUCK = bt(2533);
const DETOUR = db(2600);
const HIT = db(2760); // 乐句重音
const WIDE = db(2866);
const VERDICT = db(2920);
const FADE = db(2973);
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
  c.push({ at: PREVIEW, s: "whoosh_s", v: 0.6 }, { at: PREVIEW + 27, s: "spark", v: 0.5 });
  c.push(endAt(RUSH, "reverse_suck", 0.6), { at: RUSH, s: "glitch", v: 0.6 }, { at: RUSH, s: "hit", v: 0.7 });
  beatsIn(RUSH + 1, HIT).forEach((f, i) => c.push({ at: f, s: "tick_lo", v: 0.2, rate: 0.9 + i * 0.02 }));
  c.push({ at: STUCK, s: "hit", v: 0.45 }, { at: DETOUR, s: "whoosh_s", v: 0.5 });
  c.push(endAt(HIT, "riser_2bar", 0.55));
  c.push({ at: HIT, s: "spark", v: 0.95 }, { at: HIT, s: "sub_boom", v: 0.85 }, { at: HIT, s: "shockwave", v: 0.6 });
  c.push({ at: WIDE, s: "whoosh_l", v: 0.55 }, { at: WIDE + 13, s: "hit", v: 0.5 });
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
  const lowB: Cam = { scale: 2.3, pitch: 30, yaw: 6, pan: focusPan(ZGC, [mid[0] - 0.02, mid[1] + 0.03], 2.3, [0, 80]) };
  const crash: Cam = { scale: 3.1, pitch: 40, yaw: -8, pan: focusPan(ZGC, MEET, 3.1, [0, 90]) };
  const after: Cam = { scale: 1.55, pitch: 22, yaw: 0, pan: focusPan(ZGC, mid, 1.55, [0, 40]) };
  const cut = (t: number) => (t > 0 ? 1 : 0);
  const cam = camTrack(f, [
    { f: PREVIEW, cam: { ...wide, scale: 1.3, pitch: 14 } },
    { f: PREVIEW + 10, cam: wide, ease: snap },
    { f: RUSH, cam: wide },
    { f: RUSH + 8, cam: { ...wide, scale: 1.75 }, ease: snap },
    { f: STUCK - 1, cam: { ...wide, scale: 1.85 } },
    { f: STUCK, cam: lowB, ease: cut },
    { f: DETOUR - 1, cam: { ...lowB, scale: 2.4 } },
    { f: DETOUR, cam: low, ease: cut },
    { f: HIT - 2, cam: { ...low, scale: 2.25 } },
    { f: HIT + 6, cam: crash, ease: snap },
    { f: WIDE - 2, cam: { ...crash, scale: 3.25 } },
    { f: WIDE + 14, cam: after, ease: snap },
  ]);
  const punch = 1 + hitEnv(f, [PREVIEW, RUSH, STUCK, DETOUR, HIT, WIDE, VERDICT], 5) * 0.05 + hitEnv(f, beatsIn(RUSH, HIT), 4, 8) * 0.01;
  const sh = shake(f, [
    { at: HIT, amp: 30 },
    { at: RUSH, amp: 14 },
    { at: VERDICT, amp: 8 },
  ]);
  const met = f >= HIT || (f >= PREVIEW + 27 && f < RUSH);
  const fade = clamp((f - FADE) / (END - FADE), 0, 1);

  const pins: MapPin[] = [
    { id: "me", at: ZGC.wgs, label: "你 · 中关村", progress: f >= PREVIEW && f < HIT ? 1 : 0, color: TOY.cyan, labelSide: "left" },
    { id: "fr", at: TZ.wgs, label: "朋友 · 通州北苑", progress: f >= PREVIEW && f < HIT ? 1 : 0, color: C.orange, labelSide: "right" },
  ];
  if (f >= HIT) pins.push({ id: "meet", at: MEET, label: "奥森—望京一带", progress: clamp((f - HIT - 4) / 10, 0, 1), color: C.gold, labelSide: "right" });
  const rushFilter = f >= RUSH && f < RUSH + 5 ? "invert(1) hue-rotate(180deg)" : hitEnv(f, [HIT], 3) > 0.3 ? "contrast(1.5) saturate(1.8)" : undefined;

  return (
    <div style={{ position: "absolute", inset: 0, background: TOY.bg, overflow: "hidden" }}>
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

      {f >= PREVIEW && f < FADE && <ToyTopBar origin="中关村 × 通州北苑" hour={hour} dur={Math.min(60, spread)} area={null} />}

      <Line f={f} at={PREVIEW} out={PREVIEW + 25} y={860} size={46}>
        两个人同时出发，两个圈第一次碰上 = 最快能见面的时间
      </Line>
      <Slam f={f} at={PREVIEW + 27} out={RUSH - 2} size={84} y={330} glow={TOY.cyan} outMode="cut">
        {`凌晨：${D.h03.first_meet_min} 分钟就能碰头`}
      </Slam>
      <Slam f={f} at={RUSH + 4} out={STUCK - 2} size={84} y={330} glow={TOY.rush} outMode="cut">
        傍晚 6 点，再来一次
      </Slam>
      <Slam f={f} at={STUCK} out={HIT - 6} size={64} y={340} rgb={0} from={1.2}>
        中间被堵死，两个圈只能往北绕……
      </Slam>

      <Shockwave f={f} at={HIT} color={C.gold} />
      <Slam f={f} at={HIT} out={WIDE - 2} size={170} glow={C.gold} color="#FFF3C4" y={-260} rgb={30}>
        {`${D.h18.first_meet_min} 分钟`}
      </Slam>
      <Slam f={f} at={HIT + 7} out={WIDE - 2} size={64} y={-120} color={C.gold} rgb={0} from={1.2}>
        才第一次碰头
      </Slam>

      {f >= WIDE && f < FADE + 8 && (
        <div style={{ position: "absolute", left: 90, bottom: 130, zIndex: 60, fontFamily: FONT }}>
          <div style={{ fontSize: 36, fontWeight: 800, color: TOY.muted }}>最快碰头时间</div>
          <div style={{ ...NUMSTYLE, fontSize: 96, fontWeight: 900, lineHeight: 1.15, color: C.white }}>
            <span style={{ color: TOY.cyan }}>凌晨 {D.h03.first_meet_min}</span>
            <span style={{ color: TOY.muted, fontSize: 64 }}> → </span>
            <span style={{ color: C.gold, textShadow: `0 0 30px ${C.gold}` }}>傍晚 {D.h18.first_meet_min}</span>
            <span style={{ fontSize: 48, color: TOY.muted }}> 分钟</span>
          </div>
          <div style={{ fontSize: 34, fontWeight: 800, color: C.gold, opacity: clamp((f - WIDE - 13) / 6, 0, 1) }}>金色 = 两个人 1 小时都能到的地方</div>
        </div>
      )}
      <Slam f={f} at={VERDICT} out={FADE + 10} size={120} y={-300} glow={C.gold}>
        约饭，请定在望京。
      </Slam>

      <LevelCard f={f} at={CARD} out={PREVIEW} no="实战 2" title="跨城约饭" sub="你在中关村，朋友在通州北苑" color={TOY.cyan} />
      <Flash f={f} hits={[HIT]} color="#FFE8A3" max={0.75} />
      <Flash f={f} hits={[PREVIEW, STUCK, DETOUR]} max={0.15} />
      <Grain f={f} />
    </div>
  );
};
