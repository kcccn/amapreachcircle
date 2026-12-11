import React from "react";
import { useCurrentFrame } from "remotion";
import { MANIFEST, originById } from "../ep01/data";
import { clamp } from "../ep01/geo";
import { CWStage, type Callout, type MapPin } from "./CWStage";
import { beatsIn, db, hitEnv, shake, FONT } from "./beat";
import { camTrack, focusPan, snap, type Cam } from "./cam";
import { C, Caption, ChapterCard, Flash, Grain, NUMSTYLE, Slam } from "./fx";
import { endAt, type Cue } from "./sfx";
import derived from "./derived.json";

type XY = [number, number];
const START = 1689;
const TTY = originById("tty");
const HLG = originById("hlg");
const ZGC = originById("zgc");
const GUOMAO = originById("guomao");
const HLG_ZGC_08 = HLG.to_landmarks.zgc[8] as number;
const TTY_GM_08 = TTY.to_landmarks.guomao[8]; // null = 60 分钟内到不了

const CARD = db(1689);
const DIVE = db(1742);
const GO = db(1795);
const WALL = db(2008);
const SPLIT = db(2061);
const CITY = db(2167);
const VERDICT = db(2274);
const END = db(2327);
const SPREAD_END = 2141; // 60 分钟到达（拍点）

const N5: XY = [116.392, 40.02]; // 北五环（立汤路口一带）
const HUITIAN: XY = [(TTY.wgs[0] + HLG.wgs[0]) / 2, (TTY.wgs[1] + HLG.wgs[1]) / 2];

export const p4aCues: Cue[] = (() => {
  const c: Cue[] = [{ at: CARD, s: "sub_boom", v: 0.8 }, { at: CARD, s: "glitch", v: 0.45 }];
  c.push({ at: DIVE, s: "whoosh_l", v: 0.55 }, { at: DIVE + 10, s: "ping", v: 0.4 }, { at: DIVE + 16, s: "ping", v: 0.4 });
  c.push({ at: GO, s: "hit", v: 0.6 });
  beatsIn(GO + 1, WALL).forEach((f) => c.push({ at: f, s: "tick_lo", v: 0.22 }));
  c.push(endAt(WALL, "riser_1bar", 0.45));
  c.push({ at: WALL, s: "metal_impact", v: 0.95 }, { at: WALL, s: "sub_boom", v: 0.7 });
  c.push({ at: SPLIT, s: "whoosh_l", v: 0.6 }, { at: SPLIT + 8, s: "hit", v: 0.6 }, { at: SPLIT + 20, s: "hit", v: 0.6 });
  c.push({ at: CITY - 2, s: "swipe_blur", v: 0.55 }, { at: CITY + 6, s: "ping", v: 0.5 }, { at: CITY + 20, s: "ping", v: 0.5 });
  c.push({ at: VERDICT, s: "stamp", v: 0.9 });
  c.push(endAt(END, "reverse_suck", 0.5));
  return c;
})();

function spreadAt(f: number) {
  if (f < GO) return 0;
  // 撞墙时顿帧 4 帧
  const ff = f >= WALL && f < WALL + 4 ? WALL : f >= WALL + 4 ? f - 4 : f;
  return 60 * clamp((ff - GO) / (SPREAD_END - GO - 4), 0, 1);
}

export const P4aHuitian: React.FC = () => {
  const f = useCurrentFrame() + START;
  const spread = spreadAt(f);

  const close: Cam = { scale: 2.7, pitch: 42, yaw: -8, pan: focusPan(TTY, HUITIAN, 2.7, [0, 120]) };
  const chase: Cam = { scale: 2.5, pitch: 38, yaw: -4, pan: focusPan(TTY, N5, 2.5, [0, 40]) };
  const high: Cam = { scale: 1.15, pitch: 16, yaw: 0, pan: focusPan(TTY, [116.37, 40.0], 1.15, [0, 20]) };
  const city: Cam = { scale: 1.8, pitch: 30, yaw: 3, pan: focusPan(TTY, [116.385, 39.975], 1.8, [0, 60]) };
  const cam = camTrack(f, [
    { f: DIVE, cam: { ...close, scale: 1.4, pitch: 20 } },
    { f: DIVE + 14, cam: close, ease: snap },
    { f: GO, cam: close },
    { f: WALL - 2, cam: chase },
    { f: WALL + 6, cam: { ...chase, scale: 2.75 }, ease: snap },
    { f: SPLIT, cam: { ...chase, scale: 2.7 } },
    { f: SPLIT + 14, cam: high, ease: snap },
    { f: CITY - 2, cam: high },
    { f: CITY + 8, cam: city, ease: snap },
    { f: END, cam: { ...city, scale: 1.9 } },
  ]);
  const punch = 1 + hitEnv(f, [DIVE, GO, WALL, SPLIT, CITY, VERDICT], 5) * 0.045;
  const sh = shake(f, [
    { at: WALL, amp: 28 },
    { at: CARD, amp: 12 },
    { at: VERDICT, amp: 10 },
  ]);

  const timeSec = (f - START) / 30;
  const pins: MapPin[] = [
    { id: "hlg", at: HLG.wgs, label: "回龙观", progress: clamp((f - DIVE - 8) / 10, 0, 1) * (f < SPLIT ? 1 : 0), color: C.pink, labelSide: "top" },
    { id: "tty", at: TTY.wgs, label: "天通苑", progress: clamp((f - DIVE - 14) / 10, 0, 1) * (f < SPLIT ? 1 : 0), color: C.orange, labelSide: "top" },
  ];
  const callouts: Callout[] = [
    { id: "zgc", text: "中关村", sub: `回龙观出发 ${HLG_ZGC_08.toFixed(1)} 分`, at: ZGC.wgs, dx: -150, dy: -40, appearAt: (CITY + 6 - START) / 30 },
    {
      id: "gm",
      text: "国贸",
      sub: TTY_GM_08 == null ? "天通苑出发 > 60 分" : `天通苑出发 ${TTY_GM_08} 分`,
      at: GUOMAO.wgs,
      dx: 90,
      dy: 40,
      appearAt: (CITY + 20 - START) / 30,
    },
  ];
  const wallGlow = f >= WALL ? Math.max(0.55, hitEnv(f, [WALL], 10, 40)) : 0;

  return (
    <div style={{ position: "absolute", inset: 0, background: C.bg, overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          transform: `translate(${sh.x}px, ${sh.y}px) scale(${punch})`,
          filter: hitEnv(f, [WALL], 3) > 0.25 ? "contrast(1.5) saturate(1.7)" : undefined,
        }}
      >
        <CWStage
          manifest={MANIFEST}
          origin={TTY}
          hour={8}
          spreadMin={spread}
          frontEdge={1}
          extraOrigins={[{ origin: HLG, hour: 8, spreadMin: spread, opacity: 0.95, tintRgb: [251, 113, 133] }]}
          refHour={f >= SPLIT ? 3 : null}
          refOpacity={f >= SPLIT ? 0.4 : 0}
          ringHighlights={{
            ring5: f >= WALL ? 0.9 : 0.35,
            ring4: 0.3,
            ring3: 0.2,
            litangAnli: f >= DIVE && f < SPLIT ? 0.85 : 0.2,
          }}
          ring5TrapGlow={wallGlow}
          customPaths={
            f >= SPLIT && f < CITY
              ? [{ id: "lat", coords: [[115.6, TTY.wgs[1]], [117.2, TTY.wgs[1]]], color: "#F8FAFC", width: 3, opacity: 0.85, dash: [14, 10], progress: snap((f - SPLIT - 10) / 12) }]
              : []
          }
          pins={pins}
          callouts={callouts}
          cameraScale={cam.scale}
          cameraPitch={cam.pitch}
          cameraYaw={cam.yaw}
          cameraPan={cam.pan}
          timeSec={timeSec}
          launchAtSec={(GO - START) / 30}
          hud="none"
          horizonHaze
        />
      </div>

      {/* 计时 HUD */}
      {f >= GO && (
        <div style={{ position: "absolute", right: 90, top: 70, zIndex: 60, fontFamily: FONT, textAlign: "right" }}>
          <div style={{ ...NUMSTYLE, fontSize: 96, fontWeight: 900, color: C.red, lineHeight: 1, textShadow: `0 0 26px ${C.red}` }}>08:00</div>
          <div style={{ ...NUMSTYLE, fontSize: 56, fontWeight: 900, color: C.white }}>
            出发 {Math.floor(spread)}
            <span style={{ fontSize: 34, color: C.dim }}> 分</span>
          </div>
        </div>
      )}

      <Caption f={f} at={DIVE + 4} out={WALL - 6} size={56} y={880}>
        {"回天地区 · 约 80 万人 · 早八一起南下"}
      </Caption>
      {f >= WALL && f < SPLIT + 6 && (
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 420, zIndex: 49, background: "linear-gradient(0deg, rgba(5,7,13,0.9) 30%, rgba(5,7,13,0) 100%)", opacity: 1 - clamp((f - SPLIT) / 6, 0, 1) }} />
      )}
      <Slam f={f} at={WALL} out={SPLIT - 2} size={170} glow={C.red} color="#FFE4E6" y={330} rgb={30}>
        北五环
      </Slam>
      <Slam f={f} at={WALL + 8} out={SPLIT - 2} size={56} y={450} color={C.white} rgb={0} from={1.15} weight={900}>
        往南的车流，卡在这一圈
      </Slam>

      {/* 南北不对称 */}
      {f >= SPLIT && f < CITY + 6 && (
        <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 1100, zIndex: 59, background: "linear-gradient(90deg, rgba(5,7,13,0.92) 0%, rgba(5,7,13,0.7) 55%, rgba(5,7,13,0) 100%)", opacity: clamp((f - SPLIT - 6) / 6, 0, 1) * (1 - clamp((f - CITY) / 6, 0, 1)) }} />
      )}
      {f >= SPLIT && f < CITY + 6 && (
        <div style={{ position: "absolute", left: 90, top: 0, bottom: 0, width: 900, zIndex: 60, fontFamily: FONT, opacity: 1 - clamp((f - CITY) / 6, 0, 1) }}>
          <div style={{ position: "absolute", top: 120, fontSize: 34, fontWeight: 800, color: C.dim }}>天通苑 · 早 8 点还剩凌晨的</div>
          <Slam f={f} at={SPLIT + 8} size={150} align="left" x={-96} y={-230} color={C.cyan} glow={C.cyan}>
            {`↑ 北 ${(derived.tty.north_ret_08 * 100).toFixed(1)}%`}
          </Slam>
          <Slam f={f} at={SPLIT + 20} size={150} align="left" x={-96} y={-40} color={C.red} glow={C.red} rgb={26}>
            {`↓ 南 ${(derived.tty.south_ret_08 * 100).toFixed(1)}%`}
          </Slam>
          <div style={{ position: "absolute", top: 690, fontSize: 30, fontWeight: 700, color: C.dim, opacity: clamp((f - SPLIT - 26) / 6, 0, 1) }}>
            以起点纬线分南北 · 1 小时驾车可达面积 · 模型推演
          </div>
        </div>
      )}

      {/* 结论 */}
      {f >= VERDICT && (
        <div style={{ position: "absolute", inset: 0, zIndex: 70, background: `rgba(5,7,13,${0.45 * clamp((f - VERDICT) / 4, 0, 1)})` }}>
          <Slam f={f} at={VERDICT} size={96} y={-60} glow={C.gold}>
            北五环一线全面受阻。
          </Slam>
          <Slam f={f} at={VERDICT + 12} size={64} y={70} color={C.gold} rgb={0} from={1.3}>
            代价：全勤奖一份。
          </Slam>
        </div>
      )}

      <ChapterCard f={f} at={CARD} out={DIVE} no="02" title="早 8 点 · 回天" sub="回龙观 + 天通苑 → 南下进城" color={C.red} />
      <Flash f={f} hits={[WALL]} color="#FF2A55" max={0.45} />
      <Flash f={f} hits={[DIVE, CITY]} max={0.2} />
      <Grain f={f} />
    </div>
  );
};
