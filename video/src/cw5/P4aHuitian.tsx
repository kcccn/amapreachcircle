import React from "react";
import { useCurrentFrame } from "remotion";
import { MANIFEST, originById } from "../ep01/data";
import { clamp } from "../ep01/geo";
import { CWStage, type Callout, type MapPin } from "../cw4/CWStage";
import { hitEnv, shake } from "../cw4/beat";
import { camTrack, focusPan, snap, type Cam } from "../cw4/cam";
import { C, Flash, Grain, Slam } from "../cw4/fx";
import { endAt, type Cue } from "../cw4/sfx";
import { beatsIn, bt, db } from "./beat5";
import { LevelCard, Line, TOY, ToyDock, ToyTopBar } from "./toy";

type XY = [number, number];
const START = 1693;
const TTY = originById("tty");
const HLG = originById("hlg");
const ZGC = originById("zgc");
const GUOMAO = originById("guomao");
const HLG_ZGC_08 = HLG.to_landmarks.zgc[8] as number;
const TTY_GM_08 = TTY.to_landmarks.guomao[8];

const CARD = db(1693);
const DIVE = db(1746);
const GO = db(1800);
const ROAD = bt(1880); // 乐句重音：立汤路 / 京藏高速流光
const WALL = bt(2000); // 乐句重音：撞北五环
const SPLIT = db(2066);
const CITY = db(2173);
const VERDICT = db(2280);
const END = db(2333);
const SPREAD_END = bt(2146);

const N5: XY = [116.392, 40.02];
const HUITIAN: XY = [(TTY.wgs[0] + HLG.wgs[0]) / 2, (TTY.wgs[1] + HLG.wgs[1]) / 2];

export const p4aCues: Cue[] = (() => {
  const c: Cue[] = [{ at: CARD, s: "sub_boom", v: 0.8 }, { at: CARD, s: "glitch", v: 0.45 }];
  c.push({ at: DIVE, s: "whoosh_l", v: 0.55 }, { at: DIVE + 10, s: "ping", v: 0.4 }, { at: DIVE + 16, s: "ping", v: 0.4 });
  c.push({ at: GO, s: "hit", v: 0.6 });
  beatsIn(GO + 1, WALL).forEach((f, i) => c.push({ at: f, s: "tick_lo", v: 0.22, rate: 0.9 + i * 0.015 }));
  c.push({ at: ROAD, s: "whoosh_s", v: 0.5 }, { at: ROAD, s: "hit", v: 0.4 });
  c.push(endAt(WALL, "riser_1bar", 0.5));
  c.push({ at: WALL, s: "metal_impact", v: 0.95 }, { at: WALL, s: "sub_boom", v: 0.75 });
  c.push({ at: SPLIT, s: "whoosh_l", v: 0.6 }, { at: SPLIT + 13, s: "hit", v: 0.55 });
  c.push({ at: CITY - 2, s: "swipe_blur", v: 0.55 }, { at: CITY + 6, s: "ping", v: 0.5 }, { at: CITY + 20, s: "ping", v: 0.5 });
  c.push({ at: VERDICT, s: "stamp", v: 0.9 });
  c.push(endAt(END, "reverse_suck", 0.5));
  return c;
})();

function spreadAt(f: number) {
  if (f < GO) return 0;
  const ff = f >= WALL && f < WALL + 4 ? WALL : f >= WALL + 4 ? f - 4 : f; // 撞墙顿帧 4 帧
  return 60 * clamp((ff - GO) / (SPREAD_END - GO - 4), 0, 1);
}

export const P4aHuitian: React.FC = () => {
  const f = useCurrentFrame() + START;
  const spread = spreadAt(f);

  const close: Cam = { scale: 2.7, pitch: 42, yaw: -8, pan: focusPan(TTY, HUITIAN, 2.7, [0, 120]) };
  const chase: Cam = { scale: 2.5, pitch: 38, yaw: -4, pan: focusPan(TTY, N5, 2.5, [0, 40]) };
  const chaseB: Cam = { scale: 2.2, pitch: 30, yaw: 6, pan: focusPan(TTY, [116.36, 40.04], 2.2, [0, 60]) };
  const high: Cam = { scale: 1.15, pitch: 16, yaw: 0, pan: focusPan(TTY, [116.37, 40.0], 1.15, [0, 20]) };
  const city: Cam = { scale: 1.8, pitch: 30, yaw: 3, pan: focusPan(TTY, [116.385, 39.975], 1.8, [0, 60]) };
  const cam = camTrack(f, [
    { f: DIVE, cam: { ...close, scale: 1.4, pitch: 20 } },
    { f: DIVE + 14, cam: close, ease: snap },
    { f: GO, cam: close },
    { f: ROAD - 1, cam: { ...close, scale: 2.5 } },
    { f: ROAD, cam: chaseB, ease: (t) => (t > 0 ? 1 : 0) }, // 硬切
    { f: WALL - 28, cam: { ...chaseB, scale: 2.3 } },
    { f: WALL - 27, cam: chase, ease: (t) => (t > 0 ? 1 : 0) }, // 硬切
    { f: WALL - 2, cam: { ...chase, scale: 2.6 } },
    { f: WALL + 6, cam: { ...chase, scale: 2.85 }, ease: snap },
    { f: SPLIT, cam: { ...chase, scale: 2.75 } },
    { f: SPLIT + 12, cam: high, ease: snap },
    { f: CITY - 2, cam: high },
    { f: CITY + 8, cam: city, ease: snap },
    { f: END, cam: { ...city, scale: 1.9 } },
  ]);
  const punch = 1 + hitEnv(f, [DIVE, GO, ROAD, WALL, SPLIT, CITY, VERDICT], 5) * 0.045 + hitEnv(f, beatsIn(GO, WALL), 4, 8) * 0.012;
  const sh = shake(f, [
    { at: WALL, amp: 30 },
    { at: CARD, amp: 12 },
    { at: VERDICT, amp: 10 },
  ]);

  const pins: MapPin[] = [
    { id: "hlg", at: HLG.wgs, label: "回龙观", progress: clamp((f - DIVE - 8) / 10, 0, 1) * (f < SPLIT ? 1 : 0), color: C.pink, labelSide: "top" },
    { id: "tty", at: TTY.wgs, label: "天通苑", progress: clamp((f - DIVE - 14) / 10, 0, 1) * (f < SPLIT ? 1 : 0), color: C.orange, labelSide: "top" },
  ];
  const callouts: Callout[] = [
    { id: "zgc", text: "中关村", sub: `回龙观开过来 ${HLG_ZGC_08.toFixed(1)} 分钟`, at: ZGC.wgs, dx: -150, dy: -40, appearAt: (CITY + 6 - START) / 30 },
    {
      id: "gm",
      text: "国贸",
      sub: TTY_GM_08 == null ? "天通苑开过来：1 小时到不了" : `天通苑开过来 ${TTY_GM_08} 分钟`,
      at: GUOMAO.wgs,
      dx: 90,
      dy: 40,
      appearAt: (CITY + 20 - START) / 30,
    },
  ];
  const wallGlow = f >= WALL ? Math.max(0.55, hitEnv(f, [WALL], 10, 40)) : 0;

  return (
    <div style={{ position: "absolute", inset: 0, background: TOY.bg, overflow: "hidden" }}>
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
          refOpacity={f >= SPLIT ? 0.85 : 0}
          ghostOrigins={f >= SPLIT ? [TTY, HLG] : []}
          ringHighlights={{
            ring5: f >= WALL ? 0.9 : 0.35,
            ring4: 0.3,
            ring3: 0.2,
            litangAnli: f >= ROAD && f < SPLIT ? 0.95 : f >= DIVE && f < SPLIT ? 0.5 : 0.2,
          }}
          ring5TrapGlow={wallGlow}
          pins={pins}
          callouts={callouts}
          cameraScale={cam.scale}
          cameraPitch={cam.pitch}
          cameraYaw={cam.yaw}
          cameraPan={cam.pan}
          timeSec={(f - START) / 30}
          launchAtSec={(GO - START) / 30}
          hud="none"
          horizonHaze
        />
      </div>

      {f >= DIVE && f < VERDICT && <ToyTopBar origin="回龙观 + 天通苑" hour={8} dur={Math.max(spread, 0)} area={null} />}
      {f >= GO && f < SPLIT && <ToyDock hour={8} dur={Math.max(5, spread)} showDur={1} showTime={0} hlDur={0.4} width={1000} />}

      <Line f={f} at={DIVE + 4} out={GO - 2} y={800} size={56}>
        你住回天，早 8 点开车进城
      </Line>
      <Line f={f} at={GO} out={ROAD - 2} y={760} size={48} color={TOY.muted}>
        开多久的滑块自己往右走：圈往外长，就是车在往外开
      </Line>
      <Line f={f} at={ROAD} out={WALL - 4} y={760} size={52}>
        回天地区约 80 万人，早高峰一起往南
      </Line>
      {f >= WALL && f < SPLIT + 6 && (
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 420, zIndex: 49, background: "linear-gradient(0deg, rgba(5,7,13,0.9) 30%, rgba(5,7,13,0) 100%)", opacity: 1 - clamp((f - SPLIT) / 6, 0, 1) }} />
      )}
      <Slam f={f} at={WALL} out={SPLIT - 2} size={170} glow={C.red} color="#FFE4E6" y={300} rgb={30}>
        北五环
      </Slam>
      <Slam f={f} at={WALL + 8} out={SPLIT - 2} size={56} y={420} color={C.white} rgb={0} from={1.15} weight={900}>
        往南的圈，卡在这一圈
      </Slam>

      {/* 拉高：凌晨轮廓对比（第 2 关学过的虚线） */}
      <Slam f={f} at={SPLIT + 13} out={CITY - 2} size={80} y={-300} glow={C.red} rgb={14} outMode="cut">
        往北一路畅通，往南寸步难行
      </Slam>
      <Line f={f} at={SPLIT + 13} out={CITY - 2} y={900} size={40} color={TOY.muted}>
        青色：同样开 1 小时，凌晨 3 点能到的范围
      </Line>

      {f >= VERDICT && (
        <div style={{ position: "absolute", inset: 0, zIndex: 70, background: `rgba(5,7,13,${0.45 * clamp((f - VERDICT) / 4, 0, 1)})` }}>
          <Slam f={f} at={VERDICT} size={96} y={-60} glow={C.gold}>
            早八进城，北五环是第一道关。
          </Slam>
          <Slam f={f} at={VERDICT + 13} size={64} y={70} color={C.gold} rgb={0} from={1.3}>
            代价：全勤奖一份。
          </Slam>
        </div>
      )}

      <LevelCard f={f} at={CARD} out={DIVE} no="实战 1" title="早八进城" sub="回龙观 + 天通苑，早 8 点同时出发" color={TOY.rush} />
      <Flash f={f} hits={[WALL]} color="#FF2A55" max={0.45} />
      <Flash f={f} hits={[DIVE, CITY, ROAD]} max={0.18} />
      <Grain f={f} />
    </div>
  );
};
