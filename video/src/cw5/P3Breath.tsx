import React from "react";
import { useCurrentFrame } from "remotion";
import { MANIFEST, originById } from "../ep01/data";
import { areaAt } from "../ep01/fields";
import { clamp } from "../ep01/geo";
import type { Origin } from "../ep01/types";
import { CWStage } from "../cw4/CWStage";
import { hitEnv, shake, FONT } from "../cw4/beat";
import { focusPan, snap } from "../cw4/cam";
import { C, Flash, Grain, NUMSTYLE, Shockwave, Slam, numFmt } from "../cw4/fx";
import { endAt, type Cue } from "../cw4/sfx";
import { beatsIn, bt, db } from "./beat5";
import { LevelCard, Line, TOY, ToyDock, ToyTopBar } from "./toy";

const START = 1160;
const ZGC = originById("zgc");
const L3 = db(1160);
const SWEEP0 = db(1213); // 03:00
const SWEEP = beatsIn(SWEEP0, bt(1426)); // 每拍 +1 小时：03 → 18
const LOW = bt(1426);
const LOW2 = bt(1453);
const SWITCH = db(1480);
/** 每拍一个起点（17:00），按「只有凌晨的 1/N」从小到大 */
const LINEUP: { id: string; base: string; name: string }[] = [
  { id: "tty", base: "tty", name: "天通苑" },
  { id: "hlg", base: "hlg", name: "回龙观" },
  { id: "wangjing", base: "wangjing", name: "望京" },
  { id: "zgc", base: "zgc", name: "中关村" },
  { id: "guomao", base: "guomao", name: "国贸" },
  { id: "wfj", base: "xidan", name: "王府井" },
  { id: "jrj", base: "jrj", name: "金融街" },
  { id: "xidan", base: "xidan", name: "西单" },
];
const CUTS = beatsIn(bt(1493), bt(1600)); // 8 拍：1493 … 1586
const WORST = db(1586);
const ASK = bt(1613);
const BEST = db(1640);
const BEST2 = bt(1666);
const END = db(1693);
const PKX = { id: "pkx", base: "daxing", name: "大兴机场" };

const ratio = (o: Origin) => o.areas_24[3][5] / o.areas_24[17][5];
const fracTxt = (r: number) => (r < 3 ? r.toFixed(1) : String(Math.round(r)));
const MIN17 = MANIFEST.origins.filter((o) => o.areas_24.reduce((b, a, h) => (a[5] < o.areas_24[b][5] ? h : b), 0) === 17).length;

export const p3Cues: Cue[] = (() => {
  const c: Cue[] = [{ at: L3, s: "sub_boom", v: 0.8 }, { at: L3, s: "glitch", v: 0.45 }];
  c.push({ at: SWEEP0, s: "whoosh_s", v: 0.4 });
  SWEEP.forEach((f, i) => {
    const h = 3 + i;
    const a = ZGC.areas_24[h][5] / ZGC.areas_24[3][5];
    c.push({ at: f, s: "tick_hi", v: 0.38, rate: 0.7 + a * 0.6 });
  });
  c.push({ at: SWEEP[5], s: "hit", v: 0.45 }); // 08:00
  c.push({ at: LOW, s: "metal_impact", v: 0.8 }, { at: LOW, s: "glitch", v: 0.4 });
  c.push({ at: LOW2, s: "hit", v: 0.5 });
  c.push({ at: SWITCH, s: "hit", v: 0.6 }, { at: SWITCH, s: "ping", v: 0.4 });
  CUTS.forEach((f, i) => c.push({ at: f, s: "whoosh_s", v: 0.25 }, { at: f, s: "tick_lo", v: 0.4 + i * 0.05, rate: 1.25 - i * 0.05 }));
  c.push({ at: WORST, s: "metal_impact", v: 0.95 }, { at: WORST, s: "sub_boom", v: 0.8 });
  c.push({ at: ASK, s: "reverse_suck", v: 0.45 });
  c.push({ at: BEST, s: "sub_boom", v: 0.9 }, { at: BEST, s: "shockwave", v: 0.8 }, { at: BEST, s: "chime", v: 0.35 });
  c.push({ at: BEST2, s: "hit", v: 0.55 });
  c.push(endAt(END, "reverse_suck", 0.5));
  return c;
})();

/** 面积—时刻曲线（线性 y 轴从 0 开始） */
const Curve: React.FC<{ f: number; hour: number; lowK: number }> = ({ f, hour, lowK }) => {
  const W = 640;
  const H = 300;
  const max = Math.max(...ZGC.areas_24.map((a) => a[5]));
  const pts = ZGC.areas_24.map((a, h) => [(h / 23) * W, H - (a[5] / max) * H] as const);
  const upto = Math.min(23, hour);
  const shown = pts.filter((_, h) => h <= Math.floor(upto));
  const fr = upto - Math.floor(upto);
  const h0 = Math.floor(upto);
  if (h0 < 23 && fr > 0) shown.push([pts[h0][0] + (pts[h0 + 1][0] - pts[h0][0]) * fr, pts[h0][1] + (pts[h0 + 1][1] - pts[h0][1]) * fr]);
  const d = shown.map((p, i) => `${i ? "L" : "M"} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
  const cur = shown[shown.length - 1];
  const p17 = pts[17];
  return (
    <div style={{ position: "absolute", right: 70, top: 200, width: W + 80, padding: "24px 30px 20px 50px", borderRadius: 26, background: "rgba(8,13,26,0.86)", zIndex: 64, fontFamily: FONT, opacity: clamp((f - SWEEP0) / 8, 0, 1) }}>
      <div style={{ fontSize: 32, fontWeight: 900, color: TOY.text, marginBottom: 12 }}>
        中关村 · 开 1 小时的面积 <span style={{ color: TOY.muted, fontSize: 26 }}>（随出发时刻）</span>
      </div>
      <svg width={W} height={H + 40} style={{ overflow: "visible" }}>
        <line x1={0} y1={H} x2={W} y2={H} stroke="rgba(148,163,184,0.4)" strokeWidth={2} />
        <rect x={(6.5 / 23) * W} y={0} width={(3.5 / 23) * W} height={H} fill={`${TOY.rush}18`} />
        <rect x={(16 / 23) * W} y={0} width={(4 / 23) * W} height={H} fill={`${TOY.rush}18`} />
        <path d={d} fill="none" stroke={TOY.cyan} strokeWidth={6} strokeLinejoin="round" />
        {cur && <circle cx={cur[0]} cy={cur[1]} r={11} fill="#fff" />}
        {lowK > 0 && (
          <>
            <circle cx={p17[0]} cy={p17[1]} r={14 + 30 * (1 - lowK)} fill="none" stroke={TOY.rush} strokeWidth={5} opacity={lowK} />
            <text x={p17[0]} y={p17[1] - 34} fill={TOY.rush} fontSize={32} fontWeight={900} textAnchor="middle" opacity={lowK}>
              {`17:00 最低 ${numFmt(ZGC.areas_24[17][5])} km²`}
            </text>
          </>
        )}
        {[0, 6, 12, 18, 23].map((h) => (
          <text key={h} x={(h / 23) * W} y={H + 34} fill={TOY.muted} fontSize={24} fontWeight={700} textAnchor="middle">
            {`${h}:00`}
          </text>
        ))}
        <text x={-14} y={12} fill={TOY.muted} fontSize={22} textAnchor="end">
          {numFmt(max)}
        </text>
        <text x={-14} y={H} fill={TOY.muted} fontSize={22} textAnchor="end">
          0
        </text>
      </svg>
    </div>
  );
};

/** 单个起点 17:00 + 凌晨轮廓（硬切镜头） */
const OriginShot: React.FC<{ f: number; at: number; item: { id: string; base: string; name: string }; hour: number; gold?: boolean }> = ({ f, at, item, hour, gold }) => {
  const o = originById(item.id);
  const base = originById(item.base);
  const own = item.id === item.base;
  const sc = 1.08 + (f - at) * 0.0015;
  const pan = focusPan(base, o.wgs, sc, [0, 50]);
  const tint: [number, number, number] = gold ? [251, 191, 36] : [244, 63, 94];
  return (
    <CWStage
      key={item.id}
      manifest={MANIFEST}
      origin={base}
      hour={hour}
      spreadMin={60}
      mainOpacity={own ? 1 : 0}
      mainTintRgb={gold ? tint : undefined}
      frontEdge={1}
      refHour={3}
      refOpacity={0.95}
      ghostOrigins={own ? [] : [o]}
      extraOrigins={own ? [] : [{ origin: o, hour, spreadMin: 60, opacity: 0.95, tintRgb: tint }]}
      ringHighlights={{ ring4: 0.3, ring5: 0.35 }}
      pins={[{ id: o.id, at: o.wgs, progress: 1, color: "#fff" }]}
      cameraScale={sc}
      cameraPitch={16}
      cameraYaw={0}
      cameraPan={pan}
      timeSec={f / 30}
      hud="none"
      horizonHaze
    />
  );
};

export const P3Breath: React.FC = () => {
  const f = useCurrentFrame() + START;

  /* 呼吸段时刻：每拍 +1 小时（短补间），LOW 时跳回 17 */
  const sweepI = SWEEP.filter((s) => f >= s).length - 1;
  let hour = 3;
  if (sweepI >= 0) hour = 3 + Math.max(0, sweepI - 1) + (sweepI > 0 ? snap((f - SWEEP[sweepI]) / 5) : 0);
  if (f >= LOW) hour = 18 - snap((f - LOW) / 5);
  const lowK = clamp((f - LOW) / 8, 0, 1);

  const inLineup = f >= CUTS[0] && f < BEST;
  const ci = CUTS.filter((c) => f >= c).length - 1;
  const item = f >= BEST ? PKX : LINEUP[Math.min(LINEUP.length - 1, Math.max(0, ci))];
  const shotAt = f >= BEST ? BEST : CUTS[Math.max(0, ci)];
  const o = originById(item.id);
  const r = ratio(o);

  const punch = 1 + hitEnv(f, [...SWEEP, ...CUTS], 4, 9) * 0.03 + hitEnv(f, [LOW, WORST, BEST], 6) * 0.06;
  const sh = shake(f, [
    { at: LOW, amp: 16 },
    { at: WORST, amp: 26 },
    { at: BEST, amp: 18 },
  ]);
  const showLineup = f >= CUTS[0];
  const areaNow = showLineup ? o.areas_24[17][5] : areaAt(ZGC, hour, 60);
  const gold = f >= BEST;

  return (
    <div style={{ position: "absolute", inset: 0, background: TOY.bg, overflow: "hidden" }}>
      <div style={{ position: "absolute", inset: 0, transform: `translate(${sh.x}px, ${sh.y}px) scale(${punch})` }}>
        {!showLineup && f >= SWEEP0 && (
          <CWStage
            manifest={MANIFEST}
            origin={ZGC}
            hour={hour}
            spreadMin={60}
            frontEdge={1}
            refHour={3}
            refOpacity={0.9}
            ringHighlights={{ ring4: 0.3, ring5: 0.35 }}
            cameraScale={1.12}
            cameraPitch={14}
            cameraYaw={0}
            cameraPan={focusPan(ZGC, ZGC.wgs, 1.12, [-330, 60])}
            timeSec={f / 30}
            hud="none"
            horizonHaze
          />
        )}
        {showLineup && <OriginShot f={f} at={shotAt} item={item} hour={17} gold={gold} />}
      </div>

      {f >= SWEEP0 && f < SWITCH && <Curve f={f} hour={f >= LOW ? 17 + (1 - lowK) : hour} lowK={lowK} />}
      {f >= SWEEP0 && (
        <ToyTopBar origin={showLineup ? item.name : "中关村"} hour={showLineup ? 17 : hour} dur={60} area={areaNow} kpiPulse={hitEnv(f, [...CUTS, BEST], 5, 12)} />
      )}
      {f >= SWEEP0 && f < SWITCH && <ToyDock hour={hour} dur={60} showDur={0} showTime={1} hlTime={hitEnv(f, SWEEP, 5, 10)} />}
      {f >= SWEEP[5] && f < SWEEP[8] && (
        <Slam f={f} at={SWEEP[5]} out={SWEEP[8]} size={72} y={-300} x={-330} glow={TOY.rush} rgb={10} from={1.3} outMode="cut">
          早高峰
        </Slam>
      )}
      {f >= SWEEP[13] && f < LOW && (
        <Slam f={f} at={SWEEP[13]} out={LOW} size={72} y={-300} x={-330} glow={TOY.rush} rgb={10} from={1.3} outMode="cut">
          晚高峰
        </Slam>
      )}
      <Slam f={f} at={LOW} out={SWITCH - 2} size={96} y={330} x={-330} glow={TOY.rush} color="#FFE4E6" rgb={22}>
        最小的不是 18 点，是 17 点
      </Slam>
      <Line f={f} at={LOW2} out={SWITCH - 2} y={1000 - 60} size={40} color={TOY.muted}>
        {`同一套算法跑 30 个起点：${MIN17} 个的最小值都在 17:00`}
      </Line>

      {/* 换个起点 */}
      {f >= SWITCH && f < CUTS[0] && (
        <div style={{ position: "absolute", inset: 0, background: TOY.bg, zIndex: 70 }}>
          <Slam f={f} at={SWITCH} size={130} glow={TOY.cyan}>
            换个起点
          </Slam>
          <Slam f={f} at={SWITCH + 4} size={44} y={110} color={TOY.muted} rgb={0} from={1.1}>
            都是 17:00 出发、开 1 小时 · 青色是各自的凌晨轮廓
          </Slam>
        </div>
      )}
      {inLineup && (
        <div style={{ position: "absolute", left: 90, bottom: 110, zIndex: 66, fontFamily: FONT }}>
          <div style={{ fontSize: 96, fontWeight: 900, color: C.white, textShadow: "0 6px 30px #000", transform: `scale(${1 + hitEnv(f, [shotAt], 3, 8) * 0.1})`, transformOrigin: "0% 100%" }}>{item.name}</div>
          <div style={{ ...NUMSTYLE, fontSize: 64, fontWeight: 900, color: TOY.rush, textShadow: `0 0 26px ${TOY.rush}` }}>
            只有凌晨的 <span style={{ fontSize: f >= WORST ? 140 : 96 }}>1/{fracTxt(r)}</span>
          </div>
        </div>
      )}
      {/* 进度：8 格 */}
      {inLineup && (
        <div style={{ position: "absolute", right: 90, bottom: 120, display: "flex", gap: 10, zIndex: 66 }}>
          {LINEUP.map((_, j) => (
            <div key={j} style={{ width: 46, height: 12, borderRadius: 6, background: j <= ci ? TOY.rush : "rgba(255,255,255,0.2)" }} />
          ))}
        </div>
      )}
      <Slam f={f} at={WORST} out={ASK - 2} size={88} y={-250} glow={TOY.rush} rgb={24} outMode="cut">
        全北京晚高峰最难开出去的地方
      </Slam>
      {f >= ASK && f < BEST && <div style={{ position: "absolute", inset: 0, zIndex: 68, background: "rgba(6,11,22,0.7)" }} />}
      <Slam f={f} at={ASK} out={BEST} size={110} glow={C.gold} z={70} outMode="cut">
        那最不怕堵的呢？
      </Slam>
      {f >= BEST && (
        <div style={{ position: "absolute", left: 90, bottom: 110, zIndex: 66, fontFamily: FONT }}>
          <div style={{ fontSize: 110, fontWeight: 900, color: "#FFF3C4", textShadow: `0 0 40px ${C.gold}` }}>大兴机场</div>
          <div style={{ ...NUMSTYLE, fontSize: 64, fontWeight: 900, color: C.gold }}>
            {`堵车只吃掉 ${Math.round((1 - originById("pkx").areas_24[17][5] / originById("pkx").areas_24[3][5]) * 100)}% · 只有凌晨的 1/${fracTxt(ratio(originById("pkx")))}`}
          </div>
        </div>
      )}
      <Slam f={f} at={BEST2} out={END - 2} size={100} y={-260} glow={C.gold} rgb={14}>
        想跑得快，先去机场。
      </Slam>

      <LevelCard f={f} at={L3} out={SWEEP0} no="第 3 关" title="城市呼吸" sub="每个整点出发一次，看圈怎么一缩一放" color={C.gold} />
      <Shockwave f={f} at={BEST} color={C.gold} />
      <Flash f={f} hits={[WORST]} color={TOY.rush} max={0.35} />
      <Flash f={f} hits={[BEST]} color="#FFE8A3" max={0.7} />
      <Flash f={f} hits={CUTS.slice(0, -1)} max={0.08} />
      <Grain f={f} />
    </div>
  );
};
