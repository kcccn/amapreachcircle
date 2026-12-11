import React from "react";
import { useCurrentFrame } from "remotion";
import { MANIFEST, originById } from "../ep01/data";
import { areaAt } from "../ep01/fields";
import { clamp } from "../ep01/geo";
import { CWStage } from "../cw4/CWStage";
import { hitEnv, shake, FONT } from "../cw4/beat";
import { focusPan, snap } from "../cw4/cam";
import { C, Flash, Grain, NUMSTYLE, Shockwave, Slam, numFmt } from "../cw4/fx";
import { endAt, type Cue } from "../cw4/sfx";
import { beatAfter, bt, db } from "./beat5";
import { TOY, accentFor, hhmm, periodName } from "./toy";

const START = 4077;
/** 有底图的 11 个起点，按晚高峰缩水程度递增 */
const IDS = ["daxing", "yizhuang", "tongzhou", "tty", "hlg", "xeqi", "wangjing", "zgc", "guomao", "jrj", "xidan"];
const ORIGINS = IDS.map(originById);
const GUOMAO = originById("guomao");
const ZGC = originById("zgc");
const SEGS = [4077, 4103, 4130, 4157, 4183, 4210, 4237, 4263, 4290, 4317, 4343].map(bt);
const COLLAPSE = bt(4370);
const DREAM1 = db(4397);
const DREAM2 = db(4450);
const TOOL = db(4557);
const PHONE = bt(4583);
const P_TIME = db(4663);
const P_SWITCH = db(4717);
const LINK = db(4770);
const CTA = db(4823);
const CTA2 = bt(4837);
const LOGO = db(4930);
const FADE = 4997;
const END = 5138;

const shrinkAt = (i: number) => beatAfter(SEGS[i] + 1, 0); // 每段第二拍缩到 17:00
const ratio = (id: string) => {
  const o = originById(id);
  return o.areas_24[3][5] / o.areas_24[17][5];
};

export const p6Cues: Cue[] = (() => {
  const c: Cue[] = [];
  SEGS.forEach((s, i) => {
    c.push({ at: s, s: "whoosh_s", v: 0.4 });
    c.push({ at: shrinkAt(i), s: i === SEGS.length - 1 ? "metal_impact" : "hit", v: 0.45 + i * 0.045 });
  });
  c.push(endAt(DREAM1, "reverse_suck", 0.7));
  c.push({ at: DREAM1, s: "sub_boom", v: 0.8 });
  c.push({ at: DREAM2, s: "shockwave", v: 0.8 }, { at: DREAM2, s: "chime", v: 0.3 });
  c.push(endAt(TOOL, "riser_1bar", 0.45), { at: TOOL, s: "sub_boom", v: 0.85 }, { at: TOOL, s: "glitch", v: 0.4 });
  c.push({ at: PHONE, s: "whoosh_l", v: 0.5 });
  for (let i = 0; i < 6; i++) c.push({ at: PHONE + 20 + i * 8, s: "tick_hi", v: 0.25, rate: 0.9 + i * 0.06 });
  for (let i = 0; i < 6; i++) c.push({ at: P_TIME + 6 + i * 6, s: "tick_lo", v: 0.25, rate: 1.2 - i * 0.05 });
  c.push({ at: P_SWITCH, s: "ping", v: 0.5 }, { at: P_SWITCH + 20, s: "wechat_pop", v: 0.45 });
  c.push({ at: LINK, s: "hit", v: 0.65 });
  c.push({ at: CTA, s: "sub_boom", v: 0.7 }, { at: CTA, s: "hit", v: 0.6 }, { at: CTA2, s: "ping", v: 0.5 });
  c.push({ at: LOGO, s: "sub_boom", v: 0.8 }, { at: LOGO, s: "shockwave", v: 0.6 });
  return c;
})();

const Montage: React.FC<{ f: number }> = ({ f }) => {
  if (f >= COLLAPSE + 8) return null;
  const i = Math.min(SEGS.length - 1, Math.max(0, SEGS.filter((s) => f >= s).length - 1));
  const o = ORIGINS[i];
  const s0 = SEGS[i];
  const sh = shrinkAt(i);
  const hour = f < sh ? 3 : 3 + 14 * snap((f - sh) / 5);
  const sc = f < sh ? 1.25 + (f - s0) * 0.004 : 1.5;
  const yaw = i % 2 ? 4 : -4;
  const punch = 1 + hitEnv(f, [s0, sh], 4) * 0.06;
  const k = shake(f, [{ at: sh, amp: 8 + i * 1.6 }]);
  const out = clamp((f - COLLAPSE) / 8, 0, 1);
  const r = ratio(o.id);
  return (
    <div style={{ position: "absolute", inset: 0, transform: `translate(${k.x}px,${k.y}px) scale(${punch * (1 - out * 0.9)})`, opacity: 1 - out }}>
      <CWStage
        key={o.id}
        manifest={MANIFEST}
        origin={o}
        hour={hour}
        spreadMin={60}
        frontEdge={1}
        refHour={f >= sh ? 3 : null}
        refOpacity={0.6}
        ringHighlights={{ ring4: 0.3, ring5: 0.35 }}
        cameraScale={sc}
        cameraPitch={26}
        cameraYaw={yaw}
        cameraPan={focusPan(o, o.wgs, sc, [0, 60])}
        timeSec={(f - START) / 30}
        hud="none"
        horizonHaze
      />
      <div style={{ position: "absolute", left: 90, bottom: 120, zIndex: 60, fontFamily: FONT }}>
        <div style={{ fontSize: 96, fontWeight: 900, color: C.white, textShadow: "0 6px 30px #000" }}>{o.name.replace(" CBD", "")}</div>
        <div style={{ ...NUMSTYLE, fontSize: 72, fontWeight: 900, lineHeight: 1.1, color: f >= sh ? TOY.rush : TOY.cyan, textShadow: `0 0 30px ${f >= sh ? TOY.rush : TOY.cyan}`, transform: `scale(${1 + hitEnv(f, [sh], 4) * 0.2})`, transformOrigin: "0% 50%" }}>
          {f >= sh ? `只有凌晨的 1/${r < 3 ? r.toFixed(1) : Math.round(r)}` : "凌晨 03:00"}
        </div>
      </div>
      <div style={{ ...NUMSTYLE, position: "absolute", right: 90, top: 70, zIndex: 60, fontFamily: FONT, fontSize: 96, fontWeight: 900, color: f >= sh ? TOY.rush : TOY.cyan }}>
        {f >= sh ? "17:00" : "03:00"}
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 64, display: "flex", justifyContent: "center", gap: 8, zIndex: 60 }}>
        {ORIGINS.map((_, j) => (
          <div key={j} style={{ width: 56, height: 8, borderRadius: 4, background: j < i ? TOY.rush : j === i ? (f >= sh ? TOY.rush : C.white) : "rgba(255,255,255,0.18)" }} />
        ))}
      </div>
    </div>
  );
};

/* ---------------- 手机里的 toy ---------------- */
const PW = 500;
const PH = 960;
const PhoneToy: React.FC<{ f: number }> = ({ f }) => {
  const enter = snap((f - PHONE) / 12);
  // 演示脚本：先拖「开多久」15→60，再拖时间 18→03，最后点「换个起点」
  const dur = f < PHONE + 18 ? 15 : f < P_TIME ? 15 + 45 * snap((f - PHONE - 18) / 46) : 60;
  const hour = f < P_TIME + 4 ? 18 : f < P_SWITCH ? 18 - 15 * snap((f - P_TIME - 4) / 40) : 3;
  const switching = f >= P_SWITCH;
  const origin = f >= P_SWITCH + 24 ? GUOMAO : ZGC;
  const acc = accentFor(hour);
  const area = areaAt(origin, hour, dur);
  // 手指位置（手机内坐标）
  const durKnobX = 150 + ((dur - 5) / 55) * 270;
  const timeKnobX = 60 + (hour / 24) * 380;
  let fx = durKnobX;
  let fy = PH - 186;
  if (f >= P_TIME) {
    fx = timeKnobX;
    fy = PH - 112;
  }
  if (f >= P_SWITCH) {
    fx = 140;
    fy = 70;
  }
  const tap = hitEnv(f, [PHONE + 14, P_TIME, P_SWITCH], 5, 14);
  const mapScale = PH / 1080;
  return (
    <div style={{ position: "absolute", left: 300, top: 60, width: PW + 36, height: PH + 36, borderRadius: 72, background: "#0b0f19", border: "4px solid #334155", boxShadow: "0 40px 120px rgba(0,0,0,0.8), 0 0 80px rgba(56,189,248,0.15)", zIndex: 70, opacity: enter, transform: `translateY(${(1 - enter) * 120}px) rotate(${(1 - enter) * -6}deg)` }}>
      <div style={{ position: "absolute", left: 18, top: 18, width: PW, height: PH, borderRadius: 56, overflow: "hidden", background: TOY.bg }}>
        <div style={{ position: "absolute", left: PW / 2 - (1920 * mapScale) / 2, top: 0, width: 1920, height: 1080, transform: `scale(${mapScale})`, transformOrigin: "0 0" }}>
          <CWStage
            key={origin.id}
            manifest={MANIFEST}
            origin={origin}
            hour={hour}
            spreadMin={dur}
            frontEdge={1}
            refHour={3}
            refOpacity={hour < 4 ? 0 : 0.7}
            ringHighlights={{ ring4: 0.3, ring5: 0.35 }}
            cameraScale={1.9}
            cameraPitch={0}
            cameraYaw={0}
            cameraPan={focusPan(origin, origin.wgs, 1.9, [0, 0])}
            timeSec={(f - START) / 30}
            hud="none"
            noVignette
          />
        </div>
        {/* 顶部胶囊 + KPI */}
        <div style={{ position: "absolute", left: 18, top: 52, right: 18, display: "flex", justifyContent: "space-between", fontFamily: FONT, color: TOY.text }}>
          <div style={{ padding: "10px 18px", borderRadius: 999, background: TOY.glass, fontSize: 22, fontWeight: 900, whiteSpace: "nowrap", boxShadow: switching && f < P_SWITCH + 24 ? `0 0 0 4px ${TOY.cyan}` : undefined }}>
            北京 · {origin.name.replace(" CBD", "")} ▾
          </div>
          <div style={{ padding: "10px 18px", borderRadius: 999, background: TOY.glass, fontSize: 26, fontWeight: 900, whiteSpace: "nowrap", ...NUMSTYLE }}>
            {numFmt(area)} <span style={{ fontSize: 16, color: TOY.muted }}>km²</span>
          </div>
        </div>
        {/* 起点列表 */}
        {switching && f < P_SWITCH + 24 && (
          <div style={{ position: "absolute", left: 18, top: 110, width: 300, padding: 14, borderRadius: 18, background: "rgba(10,16,30,0.95)", fontFamily: FONT, fontSize: 24, fontWeight: 800, color: TOY.text, opacity: snap((f - P_SWITCH) / 6) }}>
            <div style={{ fontSize: 18, color: TOY.muted, marginBottom: 6 }}>搜索地标（如：国贸、回龙观）</div>
            {["中关村", "国贸 CBD", "回龙观", "天通苑", "望京"].map((n, i) => (
              <div key={n} style={{ padding: "8px 10px", borderRadius: 10, background: i === 1 && f >= P_SWITCH + 16 ? `${TOY.cyan}44` : undefined }}>
                {n}
              </div>
            ))}
          </div>
        )}
        {/* 底部 dock */}
        <div style={{ position: "absolute", left: 14, right: 14, bottom: 26, padding: "14px 18px", borderRadius: 26, background: TOY.glass, fontFamily: FONT, color: TOY.text }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, height: 44 }}>
            <span style={{ fontSize: 18, color: TOY.muted, whiteSpace: "nowrap" }}>
              开多久 <b style={{ ...NUMSTYLE, color: acc, fontSize: 22 }}>{Math.round(dur)} 分钟</b>
            </span>
            <div style={{ position: "relative", flex: 1, height: 8, borderRadius: 99, background: "rgba(148,163,184,0.25)" }}>
              <div style={{ width: `${((dur - 5) / 55) * 100}%`, height: "100%", borderRadius: 99, background: acc }} />
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, height: 44, marginTop: 6 }}>
            <span style={{ ...NUMSTYLE, fontSize: 22, color: acc, fontWeight: 900, whiteSpace: "nowrap" }}>
              {periodName(hour)} {hhmm(hour)}
            </span>
            <div style={{ position: "relative", flex: 1, height: 8, borderRadius: 99, background: "rgba(148,163,184,0.25)" }}>
              <div style={{ position: "absolute", left: `${(hour / 24) * 100}%`, top: -8, width: 24, height: 24, marginLeft: -12, borderRadius: 12, background: "#fff" }} />
            </div>
          </div>
        </div>
        {/* 手指 */}
        <div style={{ position: "absolute", left: fx - 26, top: fy - 26, width: 52, height: 52, borderRadius: 26, background: "rgba(255,255,255,0.35)", border: "3px solid #fff", transform: `scale(${1 - tap * 0.25})`, boxShadow: `0 0 0 ${tap * 30}px rgba(255,255,255,${0.25 * tap})`, opacity: f >= PHONE + 10 ? 1 : 0 }} />
      </div>
    </div>
  );
};

const Steps: React.FC<{ f: number }> = ({ f }) => {
  const items: [number, string, string][] = [
    [PHONE + 14, "第 1 关 · 开多久", "拖滑块，看圈怎么长"],
    [P_TIME, "第 2 关 · 几点走", "换出发时刻，看堵车吃掉多少"],
    [P_SWITCH, "换个起点", "搜你家、你公司"],
  ];
  return (
    <div style={{ position: "absolute", left: 960, top: 230, zIndex: 70, fontFamily: FONT }}>
      {items.map(([at, t, sub], i) => {
        const on = f >= at;
        const k = snap((f - at) / 8);
        return (
          <div key={i} style={{ marginBottom: 44, opacity: on ? 0.35 + 0.65 * k : 0.25, transform: `translateX(${on ? (1 - k) * 30 : 0}px)` }}>
            <div style={{ fontSize: 64, fontWeight: 900, color: on ? C.white : TOY.muted }}>{t}</div>
            <div style={{ fontSize: 36, fontWeight: 800, color: on ? TOY.cyan : TOY.muted }}>{sub}</div>
          </div>
        );
      })}
    </div>
  );
};

export const P6Toy: React.FC = () => {
  const f = useCurrentFrame() + START;
  const fade = clamp((f - FADE) / (END - FADE - 40), 0, 1);
  const inDream = f >= DREAM1 && f < TOOL;

  return (
    <div style={{ position: "absolute", inset: 0, background: TOY.bg, overflow: "hidden" }}>
      <Montage f={f} />

      {f >= DREAM2 && f < TOOL + 6 && (
        <div style={{ position: "absolute", inset: 0, opacity: 0.55 * clamp((f - DREAM2) / 10, 0, 1) * (1 - clamp((f - TOOL) / 6, 0, 1)) }}>
          <CWStage
            manifest={MANIFEST}
            origin={GUOMAO}
            hour={3}
            spreadMin={60 * clamp((f - DREAM2) / 100, 0, 1)}
            mainTintRgb={[251, 191, 36]}
            frontEdge={1}
            cameraScale={1.1}
            cameraPitch={22}
            cameraYaw={0}
            cameraPan={focusPan(GUOMAO, GUOMAO.wgs, 1.1, [0, 40])}
            timeSec={(f - START) / 30}
            launchAtSec={(DREAM2 - START) / 30}
            hud="none"
            horizonHaze
          />
        </div>
      )}
      {inDream && (
        <>
          <Slam f={f} at={DREAM1} out={DREAM2 - 4} size={130} glow={C.gold} color="#FFF3C4" rgb={20}>
            我有一个梦想——
          </Slam>
          <Slam f={f} at={DREAM2} out={TOOL - 6} size={120} glow={C.gold} color={C.gold} rgb={24}>
            早八一小时，能到国贸。
          </Slam>
        </>
      )}

      {/* 工具揭示 */}
      {f >= TOOL && f < CTA && (
        <div style={{ position: "absolute", inset: 0, zIndex: 68, background: TOY.bg }}>
          <Slam f={f} at={TOOL} out={PHONE - 2} size={100} glow={TOY.cyan} outMode="cut">
            以上所有画面，都来自这个工具
          </Slam>
          <Slam f={f} at={TOOL + 7} out={PHONE - 2} size={52} y={110} color={TOY.muted} rgb={0} from={1.15} outMode="cut">
            「北京 · 一小时能开多远」· B 站小工具
          </Slam>
          {f >= PHONE && <PhoneToy f={f} />}
          {f >= PHONE && <Steps f={f} />}
          {f >= P_SWITCH + 20 && (
            <div style={{ position: "absolute", left: 960, top: 760, zIndex: 70, fontFamily: FONT, fontSize: 48, fontWeight: 900, color: C.gold, opacity: snap((f - P_SWITCH - 20) / 8) }}>
              换成你常出发的地点，
              <br />
              看看 1 小时能开多远
            </div>
          )}
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 36, textAlign: "center", zIndex: 70, fontFamily: FONT, fontSize: 26, fontWeight: 700, color: "rgba(203,213,225,0.75)", opacity: clamp((f - P_TIME) / 10, 0, 1) }}>
            {`模型推演，非实时路况 · OpenStreetMap 路网 + BPR 分时拥堵模型 · 140 个实测点校验，误差 ${MANIFEST.validation_mape}%`}
          </div>
          {f >= LINK && <div style={{ position: "absolute", inset: 0, zIndex: 72, background: `rgba(6,11,22,${0.75 * snap((f - LINK) / 6)})` }} />}
          <Slam f={f} at={LINK} out={CTA} size={96} glow={TOY.cyan} z={74} outMode="cut">
            入口在简介和置顶评论
          </Slam>
        </div>
      )}

      {f >= CTA && (
        <div style={{ position: "absolute", inset: 0, zIndex: 72, background: TOY.bg, opacity: 1 - fade }}>
          <Slam f={f} at={CTA} size={130} y={-90} glow={C.white}>
            你家 1 小时能开多远？
          </Slam>
          <Slam f={f} at={CTA2} size={64} y={70} color={C.gold} rgb={0} from={1.25}>
            评论区晒出你的截图
          </Slam>
          {f >= LOGO && (
            <>
              <Slam f={f} at={LOGO} size={56} y={330} color={C.dim} rgb={8} from={1.3} weight={900} letter={0.2}>
                北京通勤大作战
              </Slam>
              <div style={{ position: "absolute", left: 0, right: 0, bottom: 60, textAlign: "center", fontFamily: FONT, fontSize: 26, fontWeight: 700, color: "rgba(203,213,225,0.7)" }}>
                © OpenStreetMap contributors · BPR 分时拥堵模型推演
              </div>
            </>
          )}
        </div>
      )}

      <Shockwave f={f} at={DREAM2} color={C.gold} />
      <Shockwave f={f} at={TOOL} color={TOY.cyan} />
      <Shockwave f={f} at={LOGO} color={C.white} maxR={900} />
      <Flash f={f} hits={[DREAM2, LOGO, TOOL]} max={0.5} />
      <Flash f={f} hits={SEGS.map((_, i) => shrinkAt(i))} color="#FF2A55" max={0.18} />
      <Grain f={f} />
    </div>
  );
};
