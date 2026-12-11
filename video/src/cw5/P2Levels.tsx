import React from "react";
import { useCurrentFrame } from "remotion";
import { MANIFEST, originById } from "../ep01/data";
import { areaAt } from "../ep01/fields";
import { clamp } from "../ep01/geo";
import { CWStage } from "../cw4/CWStage";
import { hitEnv, shake } from "../cw4/beat";
import { focusPan, snap, type Cam } from "../cw4/cam";
import { C, Flash, Grain, Shockwave, Slam, numFmt } from "../cw4/fx";
import { endAt, type Cue } from "../cw4/sfx";
import { bt, db } from "./beat5";
import { toScreen } from "./cam5";
import { LevelCard, Line, Note, TOY, ToyDock, ToyTopBar } from "./toy";
import D5 from "./derived5.json";

type XY = [number, number];
const START = 467;
const ZGC = originById("zgc");
const A03 = ZGC.areas_24[3][5];
const A18 = ZGC.areas_24[18][5];
const EAT = Math.round((1 - A18 / A03) * 100);
const FRAC = Math.round(A03 / A18);

const TITLE = db(467);
const SUB = bt(493);
const L1 = db(520);
/** 第 1 关：开多久滑块每拍跳一档 */
const DUR_STEPS: [number, number][] = [
  [db(573), 5],
  [bt(600), 10],
  [db(627), 15],
  [db(733), 30],
  [bt(760), 45],
  [db(787), 60],
];
const NOTE_FILL = bt(640);
const NOTE_EDGE = db(680);
const AREA = db(840);
const RING5 = bt(867);
const L2 = db(893);
/** 第 2 关：时间滑块每拍往左拖 */
const TIME_STEPS: [number, number][] = [
  [db(947), 18],
  [bt(960), 14],
  [bt(973), 10],
  [bt(987), 6],
  [db(1000), 3],
];
const T3 = db(1000);
const GHOST = bt(1027);
const BACK = db(1053);
const EATEN = bt(1080);
const FRAC_AT = db(1107);
const DEF = bt(1120);
const END = db(1160);

const stepVal = (f: number, steps: [number, number][], tween = 5) => {
  let v = steps[0][1];
  for (let i = 0; i < steps.length; i++) {
    const [at, val] = steps[i];
    if (f >= at) {
      const prev = i > 0 ? steps[i - 1][1] : val;
      v = prev + (val - prev) * snap((f - at) / tween);
    }
  }
  return v;
};

export const p2Cues: Cue[] = (() => {
  const c: Cue[] = [{ at: TITLE, s: "sub_boom", v: 0.95 }, { at: TITLE, s: "shockwave", v: 0.85 }];
  c.push({ at: SUB, s: "hit", v: 0.5 });
  c.push({ at: L1, s: "glitch", v: 0.45 }, { at: L1, s: "hit", v: 0.6 });
  DUR_STEPS.forEach(([at], i) => c.push({ at, s: "tick_hi", v: 0.55, rate: 0.85 + i * 0.08 }, { at, s: "whoosh_s", v: i === 0 || i >= 3 ? 0.4 : 0.2 }));
  c.push({ at: NOTE_FILL, s: "ping", v: 0.45 }, { at: NOTE_EDGE, s: "ping", v: 0.55 }, { at: NOTE_EDGE, s: "hit", v: 0.4 });
  c.push({ at: AREA, s: "metal_impact", v: 0.6 });
  for (let i = 0; i < 10; i++) c.push({ at: AREA + 2 + i, s: "tick_hi", v: 0.2 });
  c.push({ at: RING5, s: "hit", v: 0.45 });
  c.push(endAt(L2, "reverse_suck", 0.5), { at: L2, s: "sub_boom", v: 0.8 }, { at: L2, s: "glitch", v: 0.45 });
  TIME_STEPS.forEach(([at], i) => c.push({ at, s: "tick_lo", v: 0.5, rate: 1.2 - i * 0.08 }, { at, s: "swipe_blur", v: 0.3 }));
  c.push({ at: T3, s: "sub_boom", v: 0.85 }, { at: T3, s: "shockwave", v: 0.6 });
  c.push({ at: GHOST, s: "ping", v: 0.5 });
  c.push(endAt(BACK, "reverse_suck", 0.6), { at: BACK, s: "metal_impact", v: 0.8 });
  c.push({ at: EATEN, s: "hit", v: 0.65 });
  c.push({ at: FRAC_AT, s: "sub_boom", v: 0.9 }, { at: FRAC_AT, s: "glitch", v: 0.4 });
  c.push({ at: DEF, s: "ping", v: 0.35 });
  c.push(endAt(END, "whoosh_l", 0.5));
  return c;
})();

/* 镜头（俯角较小，注解箭头才能准确指到地图上） */
const camAt = (scale: number, pitch: number, off: XY = [0, 40], yaw = 0): Cam => ({ scale, pitch, yaw, pan: focusPan(ZGC, ZGC.wgs, scale, off) });
const CLOSE = camAt(7.5, 14, [0, 60]);
const MID = camAt(2.3, 18, [0, 50], -3);
const WIDE = camAt(1.12, 16, [0, 40]);
const WIDE_B = camAt(1.25, 22, [0, 60], 3);
const XWIDE = camAt(1.02, 12, [-60, 30]);

export const P2Levels: React.FC = () => {
  const f = useCurrentFrame() + START;
  const inL1 = f >= DUR_STEPS[0][0] && f < L2;
  const inL2 = f >= TIME_STEPS[0][0];
  const dur = inL2 ? 60 : stepVal(f, DUR_STEPS);
  const hour = f >= BACK ? 18 + (3 - 18) * (1 - snap((f - BACK) / 5)) : inL2 ? stepVal(f, TIME_STEPS, 6) : 18;

  /* 镜头：每次滑块跳档 = 一次硬切景别 */
  let cam: Cam = CLOSE;
  if (inL1) cam = f < DUR_STEPS[3][0] ? CLOSE : f < DUR_STEPS[5][0] ? MID : WIDE;
  if (inL1 && f >= DUR_STEPS[3][0] && f < DUR_STEPS[4][0]) cam = MID;
  if (inL1 && f >= DUR_STEPS[4][0] && f < DUR_STEPS[5][0]) cam = { ...MID, scale: 1.7, pan: focusPan(ZGC, ZGC.wgs, 1.7, [0, 40]) };
  if (inL2) {
    const i = TIME_STEPS.filter(([at]) => f >= at).length - 1;
    cam = f >= T3 ? XWIDE : [WIDE, WIDE_B, WIDE, WIDE_B, XWIDE][i];
  }
  /* 第 1 关的 60 分钟定格：缓慢推近 */
  if (inL1 && f >= DUR_STEPS[5][0]) cam = { ...WIDE, scale: WIDE.scale + (f - DUR_STEPS[5][0]) * 0.0006 };

  const allHits = [...DUR_STEPS.map((s) => s[0]), ...TIME_STEPS.map((s) => s[0]), BACK, AREA, FRAC_AT];
  const punch = 1 + hitEnv(f, allHits, 4, 10) * 0.035 + hitEnv(f, [TITLE, T3], 6) * 0.05;
  const sh = shake(f, [
    { at: TITLE, amp: 24 },
    { at: T3, amp: 18 },
    { at: BACK, amp: 16 },
    { at: FRAC_AT, amp: 14 },
  ]);

  const area = areaAt(ZGC, hour, dur);
  const showMap = f >= DUR_STEPS[0][0];

  // 注解目标点（屏幕坐标）
  const pFill = toScreen(ZGC, D5.zgc_inside15 as XY, CLOSE);
  const pEdge = toScreen(ZGC, D5.zgc_edge15 as XY, CLOSE);
  const pGhost = toScreen(ZGC, D5.zgc03_edge60 as XY, XWIDE);

  return (
    <div style={{ position: "absolute", inset: 0, background: TOY.bg, overflow: "hidden" }}>
      {showMap && (
        <div style={{ position: "absolute", inset: 0, transform: `translate(${sh.x}px, ${sh.y}px) scale(${punch})` }}>
          <CWStage
            manifest={MANIFEST}
            origin={ZGC}
            hour={hour}
            spreadMin={dur}
            frontEdge={1}
            refHour={f >= GHOST ? 3 : null}
            refOpacity={f >= GHOST ? 1 : 0}
            ringHighlights={{ ring4: inL1 && dur < 40 ? 0.15 : 0.3, ring5: inL2 ? 0.45 : 0.3 }}
            pins={[{ id: "you", at: ZGC.wgs, label: inL1 && dur <= 15 ? "你" : undefined, progress: clamp((f - DUR_STEPS[0][0]) / 8, 0, 1), color: "#fff", labelSide: "top" }]}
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

      {/* 片名 */}
      <Shockwave f={f} at={TITLE} color={C.gold} />
      <Slam f={f} at={TITLE} out={L1} size={200} glow={C.gold} y={f >= SUB ? -60 * snap((f - SUB) / 8) : 0} rgb={26} outMode="cut">
        北京通勤大作战
      </Slam>
      <Slam f={f} at={SUB} out={L1} size={60} y={90} color={TOY.cyan} rgb={0} from={1.2} weight={900} letter={0.18} outMode="cut">
        一小时能开多远
      </Slam>

      {/* toy 界面 */}
      {showMap && <ToyTopBar origin="中关村" hour={hour} dur={dur} area={area} kpiPulse={hitEnv(f, [AREA, T3, BACK], 6, 20)} />}
      {showMap && (
        <ToyDock
          hour={hour}
          dur={dur}
          showDur={inL1 ? 1 : 0.35}
          showTime={inL2 ? 1 : 0}
          hlDur={inL1 ? hitEnv(f, DUR_STEPS.map((s) => s[0]), 6, 14) : 0}
          hlTime={inL2 ? hitEnv(f, [...TIME_STEPS.map((s) => s[0]), BACK], 6, 14) : 0}
        />
      )}

      {/* 第 1 关：注解 */}
      <Note f={f} at={NOTE_FILL} out={NOTE_EDGE - 2} tx={pFill[0]} ty={pFill[1]} x={pFill[0] - 200} y={pFill[1] - 300} color={TOY.rush}>
        涂色 = 15 分钟内能开到的所有地方
      </Note>
      <Note f={f} at={NOTE_EDGE} out={DUR_STEPS[3][0] - 2} tx={pEdge[0]} ty={pEdge[1]} x={pEdge[0] + 260} y={pEdge[1] + 230} color="#fff" size={58}>
        外圈这条亮线，叫「等时圈」
      </Note>
      <Line f={f} at={NOTE_EDGE + 8} out={DUR_STEPS[3][0] - 2} y={760} size={44} color={TOY.muted}>
        线上每一点，都刚好要开 15 分钟
      </Line>
      <Line f={f} at={DUR_STEPS[3][0]} out={AREA - 2} y={760} size={52}>
        开得越久，圈越大
      </Line>
      <Note f={f} at={AREA} out={L2 - 2} tx={1700} ty={130} x={1400} y={380} color={TOY.rush} size={56}>
        {`圈里的面积：${numFmt(A18)} km²`}
      </Note>
      <Line f={f} at={RING5} out={L2 - 2} y={560} size={60}>
        {`≈ ${(A18 / D5.wuhuan_km2).toFixed(1)} 个北京五环内那么大`}
      </Line>

      {/* 第 2 关 */}
      <Line f={f} at={TIME_STEPS[0][0]} out={T3 - 2} y={240} size={60}>
        换个时间，如果凌晨 3 点出发呢？
      </Line>
      <Slam f={f} at={T3} out={GHOST - 2} size={170} y={-40} glow={TOY.cyan} color="#E0F2FE" rgb={26} outMode="cut">
        {`${numFmt(A03)} km²`}
      </Slam>
      <Note f={f} at={GHOST} out={EATEN - 2} tx={pGhost[0]} ty={pGhost[1]} x={pGhost[0] + 380} y={pGhost[1] - 300} color={TOY.cyan} size={56}>
        凌晨的范围留在底下：「凌晨轮廓」
      </Note>
      <Slam f={f} at={EATEN} out={END - 4} size={96} y={-250} color={C.white} glow={TOY.rush} rgb={18}>
        {`堵车吃掉了 ${EAT}% 的地盘`}
      </Slam>
      {f >= FRAC_AT && <div style={{ position: "absolute", inset: 0, zIndex: 60, background: `rgba(6,11,22,${0.55 * clamp((f - FRAC_AT) / 4, 0, 1)})` }} />}
      <Slam f={f} at={FRAC_AT} out={END - 4} size={200} y={-20} glow={TOY.rush} color="#FFE4E6" rgb={30}>
        {`只有凌晨的 1/${FRAC}`}
      </Slam>
      <Line f={f} at={DEF} out={END - 4} y={700} size={44} color={TOY.muted}>
        {`1/${FRAC} = 傍晚 6 点的面积 ÷ 凌晨 3 点的面积，后面都用它比`}
      </Line>

      <LevelCard f={f} at={L1} out={DUR_STEPS[0][0]} no="第 1 关" title="开多久" sub="同一时刻出发：开得越久，能到得越远" color={TOY.cyan} />
      <LevelCard f={f} at={L2} out={TIME_STEPS[0][0]} no="第 2 关" title="几点走" sub="同样开 1 小时：换个出发时刻" color={TOY.rush} />

      <Flash f={f} hits={[TITLE]} max={0.8} />
      <Flash f={f} hits={[T3]} color={TOY.cyan} max={0.3} />
      <Flash f={f} hits={[BACK, FRAC_AT]} color={TOY.rush} max={0.22} />
      <Grain f={f} />
    </div>
  );
};
