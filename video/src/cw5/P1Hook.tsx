import React from "react";
import { useCurrentFrame } from "remotion";
import { MANIFEST, originById } from "../ep01/data";
import { clamp } from "../ep01/geo";
import { CWStage } from "../cw4/CWStage";
import { hitEnv, shake, FONT } from "../cw4/beat";
import { focusPan, snap, type Cam } from "../cw4/cam";
import { C, Flash, Grain, NUMSTYLE, Slam, TypeText, numFmt } from "../cw4/fx";
import { endAt, type Cue } from "../cw4/sfx";
import { bt, db } from "./beat5";
import { TOY, ToyTopBar } from "./toy";

const ZGC = originById("zgc");
const A03 = ZGC.areas_24[3][5];
const A18 = ZGC.areas_24[18][5];
const RATIO = Math.round(A03 / A18);

const Q2 = db(40); // 地图出现，18:00 蔓延
const FIRST = db(93); // 第一次硬切到 03:00
/** 对打切点：小节 → 拍 → 半拍，越切越快 */
const SWAPS = [db(93), db(147), bt(173), db(200), bt(213), bt(227), bt(240), db(253), 260, bt(267), 273, bt(280), 287, bt(293), 300];
const SETTLE = db(307);
const DIFF = bt(333);
const WHY = db(360);
const TOOL = bt(387);
const IMP = db(413);
const END = db(467);

/** 当前帧显示的时刻：SWAPS 之间 03 / 18 交替 */
function hourAt(f: number) {
  if (f < FIRST) return 18;
  if (f >= SETTLE) return 18;
  const n = SWAPS.filter((s) => f >= s).length;
  return n % 2 === 1 ? 3 : 18;
}

export const p1Cues: Cue[] = (() => {
  const c: Cue[] = [];
  const t = "18:00 下班，你在中关村刚发动汽车。";
  for (let i = 0; i < t.length; i += 1) if (t[i] !== " ") c.push({ at: 2 + i * 2, s: "key_type", v: 0.4 });
  c.push({ at: Q2, s: "hit", v: 0.6 }, { at: Q2, s: "whoosh_s", v: 0.4 });
  SWAPS.forEach((s, i) => {
    const big = i < 4;
    c.push({ at: s, s: hourAtCue(i) === 3 ? "tick_hi" : "tick_lo", v: big ? 0.7 : 0.5 });
    if (big) c.push({ at: s, s: "whoosh_s", v: 0.35 });
  });
  c.push(endAt(SETTLE, "reverse_suck", 0.55));
  c.push({ at: SETTLE, s: "metal_impact", v: 0.7 });
  c.push({ at: DIFF, s: "hit", v: 0.7 });
  c.push({ at: WHY, s: "sub_boom", v: 0.9 }, { at: WHY, s: "glitch", v: 0.5 });
  c.push({ at: TOOL, s: "whoosh_s", v: 0.4 });
  c.push(endAt(END, "riser_2bar", 0.7));
  return c;
})();
function hourAtCue(i: number) {
  return (i + 1) % 2 === 1 ? 3 : 18;
}

export const P1Hook: React.FC = () => {
  const f = useCurrentFrame();
  const hour = hourAt(f);
  const swapIdx = SWAPS.filter((s) => f >= s).length;
  const lastSwap = swapIdx > 0 ? SWAPS[swapIdx - 1] : Q2;

  /* 每次硬切换一个景别：交替特写 / 全景，并轻微转角 */
  const variants: Cam[] = [
    { scale: 1.05, pitch: 18, yaw: 0, pan: focusPan(ZGC, ZGC.wgs, 1.05, [0, 40]) },
    { scale: 1.3, pitch: 26, yaw: -5, pan: focusPan(ZGC, ZGC.wgs, 1.3, [0, 70]) },
    { scale: 1.12, pitch: 14, yaw: 4, pan: focusPan(ZGC, ZGC.wgs, 1.12, [0, 30]) },
  ];
  const intro: Cam = { scale: 1.6, pitch: 30, yaw: -6, pan: focusPan(ZGC, ZGC.wgs, 1.6, [0, 90]) };
  let cam: Cam = f < FIRST ? intro : f >= SETTLE ? variants[0] : variants[swapIdx % 3];
  if (f < FIRST) {
    // 18:00 蔓延时缓慢拉远到全景
    const k = clamp((f - Q2) / (FIRST - Q2), 0, 1);
    cam = { ...intro, scale: 1.6 - 0.45 * k, pitch: 30 - 10 * k, pan: focusPan(ZGC, ZGC.wgs, 1.6 - 0.45 * k, [0, 90 - 40 * k]) };
  }
  const spread = f < Q2 ? 0 : f < FIRST ? 60 * snap((f - Q2) / (FIRST - Q2 - 6)) : 60;
  const punch = 1 + hitEnv(f, [lastSwap], 4, 10) * (swapIdx <= 4 ? 0.05 : 0.025) + hitEnv(f, [SETTLE, WHY], 5) * 0.05;
  const sh = shake(f, [
    { at: SETTLE, amp: 16 },
    { at: WHY, amp: 26 },
  ]);
  const imp = clamp((f - IMP) / (END - IMP), 0, 1);
  const area = f < Q2 ? null : f < FIRST ? ZGC.areas_24[18][5] * snap((f - Q2) / (FIRST - Q2 - 6)) : hour === 3 ? A03 : A18;
  const acc = hour === 3 ? TOY.cyan : TOY.rush;

  return (
    <div style={{ position: "absolute", inset: 0, background: TOY.bg, overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          transform: `translate(${sh.x}px, ${sh.y}px) scale(${punch * (1 - imp * 0.4)})`,
          clipPath: imp > 0 ? `circle(${(1 - Math.pow(imp, 1.8)) * 1150 + 6}px at 50% 50%)` : undefined,
          filter: f >= WHY && f < IMP ? `brightness(${0.55}) saturate(0.7)` : undefined,
          opacity: f < Q2 ? 0 : 1,
        }}
      >
        <CWStage
          manifest={MANIFEST}
          origin={ZGC}
          hour={hour}
          spreadMin={spread}
          frontEdge={1}
          refHour={f >= SETTLE ? 3 : null}
          refOpacity={f >= SETTLE ? 0.9 : 0}
          ringHighlights={{ ring4: 0.3, ring5: 0.4 }}
          pins={[{ id: "you", at: ZGC.wgs, label: "你 · 中关村", progress: clamp((f - Q2) / 8, 0, 1), color: "#fff", labelSide: "right" }]}
          cameraScale={cam.scale}
          cameraPitch={cam.pitch}
          cameraYaw={cam.yaw}
          cameraPan={cam.pan}
          timeSec={f / 30}
          launchAtSec={Q2 / 30}
          hud="none"
          horizonHaze
        />
      </div>
      {imp > 0 && <div style={{ position: "absolute", inset: 0, background: "#fff", opacity: Math.pow(imp, 3) * 0.9, clipPath: `circle(${(1 - Math.pow(imp, 1.8)) * 1150 + 6}px at 50% 50%)`, zIndex: 92 }} />}

      {f < IMP && <ToyTopBar origin="中关村" hour={hour} dur={60} area={area} enter={clamp(f / 10, 0, 1)} kpiPulse={hitEnv(f, [lastSwap], 4, 10)} />}

      {/* 开场打字：toy 教程原句 */}
      {f < FIRST && (
        <div style={{ position: "absolute", left: 0, right: 0, top: f < Q2 ? 430 : 820, textAlign: "center", zIndex: 70, transition: "none" }}>
          <TypeText f={f} at={2} text="18:00 下班，你在中关村刚发动汽车。" rate={2} style={{ fontSize: f < Q2 ? 78 : 56, fontWeight: 900, color: C.white, textShadow: "0 6px 30px #000", whiteSpace: "nowrap" }} />
        </div>
      )}
      <Slam f={f} at={Q2} out={FIRST - 2} size={110} y={-230} glow={TOY.rush} outMode="cut">
        开 1 小时，能开多远？
      </Slam>

      {/* 对打阶段：大号时刻 + 面积 */}
      {f >= FIRST && f < SETTLE && (
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 120, textAlign: "center", zIndex: 68, fontFamily: FONT }}>
          <div style={{ ...NUMSTYLE, fontSize: 150, fontWeight: 900, lineHeight: 1, color: acc, textShadow: `0 0 40px ${acc}, 0 10px 40px #000`, transform: `scale(${1 + hitEnv(f, [lastSwap], 3, 8) * 0.12})` }}>
            {hour === 3 ? "凌晨 03:00" : "傍晚 18:00"}
          </div>
          <div style={{ ...NUMSTYLE, fontSize: 64, fontWeight: 900, color: C.white, textShadow: "0 6px 24px #000" }}>
            开 1 小时 · {numFmt(hour === 3 ? A03 : A18)} km²
          </div>
        </div>
      )}

      {f >= SETTLE && f < WHY && <div style={{ position: "absolute", inset: 0, zIndex: 60, background: "radial-gradient(ellipse at 50% 55%, rgba(6,11,22,0.1) 30%, rgba(6,11,22,0.75) 100%)" }} />}
      <Slam f={f} at={SETTLE} out={WHY - 2} size={84} y={-250} color={C.white} rgb={0} from={1.25} outMode="cut">
        同一辆车，同样开 1 小时
      </Slam>
      {f >= SETTLE && f < WHY && (
        <div style={{ position: "absolute", right: 120, top: 640, zIndex: 66, fontFamily: FONT, fontSize: 40, fontWeight: 900, lineHeight: 1.5, opacity: clamp((f - SETTLE - 4) / 6, 0, 1) }}>
          <div style={{ color: TOY.cyan }}>■ 青色：凌晨 3 点出发</div>
          <div style={{ color: TOY.rush }}>■ 红色：傍晚 6 点出发</div>
        </div>
      )}
      <Slam f={f} at={DIFF} out={WHY - 2} size={150} y={260} glow={TOY.rush} rgb={22} outMode="cut">
        {`差了 ${RATIO} 倍`}
      </Slam>
      <Slam f={f} at={WHY} out={IMP} size={240} glow={C.gold} color="#FFF3C4" rgb={30} y={-40}>
        为什么？
      </Slam>
      <Slam f={f} at={TOOL} out={IMP} size={56} y={150} rgb={0} from={1.2}>
        用一个工具，一关一关拆开看
      </Slam>

      <Flash f={f} hits={[Q2]} max={0.25} />
      <Flash f={f} hits={[WHY]} max={0.5} />
      <Flash f={f} hits={SWAPS.slice(0, 4)} color={TOY.cyan} max={0.12} />
      <Grain f={f} />
    </div>
  );
};
