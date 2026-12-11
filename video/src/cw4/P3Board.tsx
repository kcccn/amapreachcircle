import React from "react";
import { useCurrentFrame } from "remotion";
import { MANIFEST, originById } from "../ep01/data";
import type { Origin } from "../ep01/types";
import { clamp } from "../ep01/geo";
import { CWStage, type ExtraOriginLayer } from "./CWStage";
import { beatsIn, db, hitEnv, shake, FONT } from "./beat";
import { camTrack, focusPan, snap, type Cam } from "./cam";
import { C, Flash, Grain, NUMSTYLE, Shockwave, Slam, SpeedLines, numFmt } from "./fx";
import { endAt, type Cue } from "./sfx";

const START = 1157;
const XIDAN = originById("xidan");
const PKX = originById("pkx");

const ret = (o: Origin) => o.areas_24[17][5] / o.areas_24[3][5];
const RANK = [...MANIFEST.origins].sort((a, b) => ret(a) - ret(b));
const WORST = RANK.slice(0, 4);
const BEST = RANK[RANK.length - 1];
const shortName = (o: Origin) => o.name.replace(" CBD", "").replace("首都机场 ", "").replace("奥林匹克公园", "奥森公园").replace("丽泽商务区", "丽泽");

const OPEN = db(1157);
const SPOT = [db(1264), db(1317), db(1370), db(1423)];
const SCAN = db(1476);
const ASK = db(1529);
const GOLD = db(1583);
const COMPARE = db(1636);
const END = db(1689);
const ROLL = beatsIn(SCAN, GOLD);

const SPOT_NOTE: Record<string, string> = {
  bjz: "下了火车，一小时也开不远",
};

export const p3Cues: Cue[] = (() => {
  const c: Cue[] = [{ at: OPEN, s: "sub_boom", v: 0.7 }, { at: OPEN, s: "whoosh_l", v: 0.5 }];
  for (let i = 0; i < 30; i++) c.push({ at: OPEN + 8 + i * 2, s: "tick_hi", v: 0.3, rate: 0.8 + i * 0.03 });
  SPOT.forEach((f, i) => c.push({ at: f - 2, s: "swipe_blur", v: 0.5 }, { at: f, s: i === 0 ? "metal_impact" : "hit", v: 0.8 }));
  ROLL.forEach((f, i) => {
    c.push({ at: f, s: "tick_lo", v: 0.5, rate: 1 + i * 0.08 });
    c.push({ at: f + 6, s: "tick_lo", v: 0.35, rate: 1 + i * 0.08 });
  });
  c.push(endAt(GOLD, "riser_1bar", 0.6));
  c.push({ at: GOLD, s: "sub_boom", v: 0.95 }, { at: GOLD, s: "shockwave", v: 0.8 }, { at: GOLD, s: "chime", v: 0.4 });
  c.push({ at: COMPARE, s: "whoosh_l", v: 0.55 }, { at: COMPARE + 14, s: "hit", v: 0.6 });
  c.push(endAt(END, "reverse_suck", 0.5));
  return c;
})();

/* 30 根竖条（保留率，线性，从 0 开始） */
const Board: React.FC<{ f: number; opacity: number; focus: number | null; gold: boolean; scan: number; header: number }> = ({ f, opacity, focus, gold, scan, header }) => {
  if (opacity < 0.01) return null;
  const maxR = ret(BEST);
  const H = 520;
  return (
    <div style={{ position: "absolute", inset: 0, zIndex: 50, opacity, fontFamily: FONT }}>
      <div style={{ position: "absolute", left: 90, top: 70, opacity: header }}>
        <div style={{ fontSize: 84, fontWeight: 900, color: C.white, textShadow: `0 0 30px ${C.red}88` }}>晚高峰被困榜</div>
        <div style={{ fontSize: 32, fontWeight: 700, color: C.dim }}>保留率 = 下午 5 点 ÷ 凌晨 3 点 的 1 小时驾车可达面积</div>
      </div>
      <div style={{ position: "absolute", left: 110, right: 110, top: 780 - H, height: H, display: "flex", alignItems: "flex-end", gap: 10 }}>
        {RANK.map((o, i) => {
          const grow = snap((f - (OPEN + 8 + i * 2)) / 10);
          const r = ret(o);
          const isFocus = focus === i;
          const isGold = gold && i === RANK.length - 1;
          const scanned = scan >= 0 && i <= scan;
          const col = isGold ? C.gold : isFocus ? C.red : i < 4 ? "rgba(251,59,92,0.85)" : scanned ? "rgba(248,250,252,0.7)" : "rgba(148,163,184,0.55)";
          return (
            <div key={o.id} style={{ flex: 1, position: "relative", height: "100%" }}>
              <div
                style={{
                  position: "absolute",
                  bottom: 0,
                  left: 0,
                  right: 0,
                  height: Math.max(3, (r / maxR) * H * grow),
                  background: col,
                  borderRadius: "5px 5px 0 0",
                  boxShadow: isGold || isFocus ? `0 0 30px ${col}` : undefined,
                }}
              />
              <div
                style={{
                  ...NUMSTYLE,
                  position: "absolute",
                  bottom: Math.max(3, (r / maxR) * H * grow) + 6,
                  left: -10,
                  right: -10,
                  textAlign: "center",
                  fontSize: 21,
                  fontWeight: 800,
                  color: isGold ? C.gold : i < 4 ? C.pink : C.dim,
                  opacity: grow,
                }}
              >
                {(r * 100).toFixed(r < 0.1 ? 1 : 0)}%
              </div>
              <div
                style={{
                  position: "absolute",
                  top: H + 12,
                  left: 0,
                  right: 0,
                  textAlign: "center",
                  fontSize: 24,
                  fontWeight: 800,
                  color: isGold ? C.gold : i < 4 ? "#fff" : "rgba(226,232,240,0.75)",
                  opacity: grow,
                  letterSpacing: "0.04em",
                }}
              >
                <span style={{ writingMode: "vertical-rl", display: "inline-block" }}>{shortName(o)}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const P3Board: React.FC = () => {
  const f = useCurrentFrame() + START;

  const spotIdx = SPOT.reduce((k, s, i) => (f >= s ? i : k), -1);
  const inSpot = f >= SPOT[0] && f < SCAN;
  const inGoldMap = f >= COMPARE;
  const spot = inSpot ? WORST[spotIdx] : null;

  /* 板子透明度：开场满屏 → 点名时退场 → 扫描时回来 → 对比地图时退场 */
  const boardOp = f < SPOT[0] ? 1 : f < SCAN ? 0 : f < COMPARE ? clamp((f - SCAN) / 6, 0, 1) : 1 - clamp((f - COMPARE) / 8, 0, 1);
  const mapOp = inSpot ? clamp((f - SPOT[0]) / 5, 0, 1) * (1 - clamp((f - (SCAN - 6)) / 6, 0, 1)) : inGoldMap ? clamp((f - COMPARE) / 8, 0, 1) : 0;

  /* 扫描光标：从第 5 名开始，鼓点逐拍加速向右，落在第 30 名 */
  let scan = -1;
  if (f >= SCAN && f < GOLD) scan = Math.floor(4 + Math.pow(clamp((f - SCAN) / (GOLD - SCAN), 0, 1), 1.6) * 25);
  if (f >= GOLD) scan = 29;

  /* 地图层 */
  const spotCam = (o: Origin): Cam => ({ scale: 2.4, pitch: 32, yaw: -6, pan: focusPan(XIDAN, o.wgs, 2.4, [260, 120]) });
  let cam: Cam = spot ? spotCam(spot) : { scale: 1.05, pitch: 18, yaw: 0, pan: [0, 0] };
  if (inSpot && spotIdx > 0) {
    cam = camTrack(f, [
      { f: SPOT[spotIdx] - 2, cam: spotCam(WORST[spotIdx - 1]) },
      { f: SPOT[spotIdx] + 6, cam: spotCam(WORST[spotIdx]), ease: snap },
    ]);
  }
  if (inGoldMap) {
    cam = camTrack(f, [
      { f: COMPARE, cam: { scale: 1.5, pitch: 26, yaw: 0, pan: focusPan(XIDAN, PKX.wgs, 1.5) } },
      { f: COMPARE + 20, cam: { scale: 1.0, pitch: 10, yaw: 0, pan: [0, 0] }, ease: snap },
    ]);
  }

  const extras: ExtraOriginLayer[] = [];
  let mainOpacity = 0;
  let ghostOrigins: Origin[] = [];
  if (spot) {
    if (spot.id === "xidan") mainOpacity = 1;
    else {
      extras.push({ origin: spot, hour: 17, spreadMin: 60, opacity: 1, tintRgb: [251, 59, 92] });
      ghostOrigins = [spot];
    }
  }
  if (inGoldMap) {
    mainOpacity = 1;
    extras.push({ origin: PKX, hour: 17, spreadMin: 60, opacity: 1, tintRgb: [251, 191, 36] });
  }

  const sh = shake(f, [{ at: SPOT[0], amp: 16 }, ...SPOT.slice(1).map((s) => ({ at: s, amp: 8 })), { at: GOLD, amp: 24 }]);
  const punch = 1 + hitEnv(f, [OPEN, ...SPOT, GOLD], 5) * 0.04 + (f >= SCAN && f < GOLD ? hitEnv(f, ROLL, 3) * 0.015 : 0);

  return (
    <div style={{ position: "absolute", inset: 0, background: C.bg, overflow: "hidden" }}>
      <div style={{ position: "absolute", inset: 0, transform: `translate(${sh.x}px, ${sh.y}px) scale(${punch})` }}>
        {mapOp > 0.01 && (
          <div style={{ position: "absolute", inset: 0, opacity: mapOp }}>
            <CWStage
              manifest={MANIFEST}
              origin={XIDAN}
              hour={17}
              spreadMin={60}
              mainOpacity={mainOpacity}
              mainTintRgb={inGoldMap ? [251, 59, 92] : undefined}
              frontEdge={1}
              extraOrigins={extras}
              refHour={spot ? 3 : null}
              refOpacity={spot ? 0.5 : 0}
              ghostOrigins={ghostOrigins}
              ringHighlights={{ ring2: 0.3, ring3: 0.3, ring4: 0.3, ring5: 0.3 }}
              cameraScale={cam.scale}
              cameraPitch={cam.pitch}
              cameraYaw={cam.yaw}
              cameraPan={cam.pan}
              timeSec={(f - START) / 30}
              hud="none"
              horizonHaze
            />
          </div>
        )}

        <Board f={f} opacity={boardOp} focus={null} gold={f >= GOLD} scan={scan} header={f >= ASK - 4 && f < GOLD ? 0 : 1} />

        {/* 点名：右侧大字 */}
        {spot && (
          <div style={{ position: "absolute", left: 90, top: 0, bottom: 0, width: 760, zIndex: 60, fontFamily: FONT }}>
            <div style={{ position: "absolute", top: 150, fontSize: 40, fontWeight: 800, color: C.pink, letterSpacing: "0.1em" }}>
              {`被困榜 · 第 ${30 - spotIdx} 名`}
            </div>
            <Slam key={spot.id} f={f} at={SPOT[spotIdx]} size={150} align="left" x={-96} y={-170} glow={C.red}>
              {shortName(spot)}
            </Slam>
            <Slam f={f} at={SPOT[spotIdx] + 4} size={210} align="left" x={-96} y={20} color={C.red} glow={C.red} rgb={20}>
              {`1/${Math.round(1 / ret(spot))}`}
            </Slam>
            <Slam f={f} at={SPOT[spotIdx] + 8} size={44} align="left" x={-96} y={190} color={C.dim} rgb={0} from={1.1} weight={800}>
              {`${numFmt(spot.areas_24[3][5])} → ${numFmt(spot.areas_24[17][5])} km²`}
            </Slam>
            {SPOT_NOTE[spot.id] && (
              <Slam f={f} at={SPOT[spotIdx] + 16} size={44} align="left" x={-96} y={270} color={C.gold} rgb={0} from={1.1} weight={800}>
                {SPOT_NOTE[spot.id]}
              </Slam>
            )}
          </div>
        )}

        {/* 扫描段提问 */}
        <Slam f={f} at={ASK} out={GOLD - 2} size={80} y={-410} rgb={0} from={1.2} outMode="cut">
          那晚高峰最自由的地方是——
        </Slam>
        <SpeedLines f={f} opacity={f >= SCAN && f < GOLD ? 0.35 + 0.4 * clamp((f - SCAN) / (GOLD - SCAN), 0, 1) : 0} />

        {/* 金色揭晓 */}
        {f >= GOLD && f < COMPARE + 8 && (
          <div style={{ position: "absolute", inset: 0, zIndex: 70, background: `rgba(5,7,13,${0.55 * (1 - clamp((f - COMPARE) / 8, 0, 1))})` }}>
            <Slam f={f} at={GOLD} out={COMPARE} size={190} glow={C.gold} color="#FFF7D6" y={-80} rgb={26}>
              {shortName(BEST)}
            </Slam>
            <Slam f={f} at={GOLD + 5} out={COMPARE} size={70} y={90} color={C.gold} rgb={0} from={1.2} weight={900}>
              {`晚高峰保留 ${(ret(BEST) * 100).toFixed(1)}%`}
            </Slam>
          </div>
        )}

        {/* 同比例尺对比 */}
        {inGoldMap && (
          <div style={{ position: "absolute", left: 90, top: 0, bottom: 0, width: 800, zIndex: 60, fontFamily: FONT }}>
            <Slam f={f} at={COMPARE + 14} size={96} align="left" x={-96} y={-200} glow={C.gold}>
              想跑得快，
            </Slam>
            <Slam f={f} at={COMPARE + 20} size={96} align="left" x={-96} y={-80} glow={C.gold} color={C.gold}>
              先去机场。
            </Slam>
            <div style={{ position: "absolute", top: 690, opacity: clamp((f - COMPARE - 24) / 6, 0, 1) }}>
              <div style={{ ...NUMSTYLE, fontSize: 40, fontWeight: 800, color: C.gold }}>{`● 大兴机场 ${numFmt(PKX.areas_24[17][5])} km²`}</div>
              <div style={{ ...NUMSTYLE, fontSize: 40, fontWeight: 800, color: C.red, marginTop: 8 }}>{`● 西单 ${numFmt(XIDAN.areas_24[17][5])} km²`}</div>
              <div style={{ fontSize: 30, fontWeight: 700, color: C.dim, marginTop: 10 }}>下午 5 点 · 同一比例尺</div>
            </div>
          </div>
        )}
      </div>

      <Shockwave f={f} at={GOLD} color={C.gold} />
      <Flash f={f} hits={[GOLD]} color="#FFE8A3" max={0.8} />
      <Flash f={f} hits={SPOT} color="#FF2A55" max={0.25} />
      <Grain f={f} />
    </div>
  );
};
