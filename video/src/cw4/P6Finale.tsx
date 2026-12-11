import React from "react";
import { useCurrentFrame } from "remotion";
import { MANIFEST, originById } from "../ep01/data";
import { clamp } from "../ep01/geo";
import { CWStage } from "./CWStage";
import { bt, db, hitEnv, shake, FONT } from "./beat";
import { focusPan, snap } from "./cam";
import { C, Flash, Grain, NUMSTYLE, Shockwave, Slam } from "./fx";
import { endAt, type Cue } from "./sfx";

const START = 4068;
/** 有 3× 底图的 11 个起点，按晚高峰缩水程度递增排列 */
const IDS = ["daxing", "yizhuang", "tongzhou", "tty", "hlg", "xeqi", "wangjing", "zgc", "guomao", "jrj", "xidan"];
const ORIGINS = IDS.map(originById);
const GUOMAO = originById("guomao");
const SEGS = [4068, 4094, 4121, 4147, 4174, 4201, 4227, 4254, 4280, 4307, 4333].map(bt);
const SEG_LEN = 26;
const COLLAPSE = db(4387) - 27; // 4360：收束
const DREAM1 = db(4387);
const DREAM2 = db(4493);
const METHOD = db(4652);
const CTA = db(4812);
const LOGO = db(4918);
const FADE = 4985;
const END = 5138;

const shrinkAt = (i: number) => SEGS[i] + 13; // 每段第二拍缩到 17:00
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
  c.push({ at: METHOD, s: "whoosh_l", v: 0.5 });
  c.push({ at: CTA, s: "hit", v: 0.7 }, { at: CTA + 14, s: "ping", v: 0.5 });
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
  const segLeft = SEG_LEN - (f - s0);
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
        refOpacity={0.45}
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
        <div style={{ ...NUMSTYLE, fontSize: 130, fontWeight: 900, lineHeight: 1, color: f >= sh ? C.red : C.cyan, textShadow: `0 0 30px ${f >= sh ? C.red : C.cyan}`, transform: `scale(${1 + hitEnv(f, [sh], 4) * 0.2})`, transformOrigin: "0% 50%" }}>
          {f >= sh ? `1/${r < 3 ? r.toFixed(1) : Math.round(r)}` : "03:00"}
        </div>
      </div>
      <div style={{ ...NUMSTYLE, position: "absolute", right: 90, top: 70, zIndex: 60, fontFamily: FONT, fontSize: 96, fontWeight: 900, color: f >= sh ? C.red : C.cyan }}>
        {f >= sh ? "17:00" : "03:00"}
      </div>
      {/* 底部 11 格进度 */}
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 64, display: "flex", justifyContent: "center", gap: 8, zIndex: 60 }}>
        {ORIGINS.map((_, j) => (
          <div key={j} style={{ width: 56, height: 8, borderRadius: 4, background: j < i ? C.red : j === i ? (segLeft > 0 ? C.white : C.red) : "rgba(255,255,255,0.18)" }} />
        ))}
      </div>
    </div>
  );
};

const MethodCard: React.FC<{ f: number }> = ({ f }) => {
  if (f < METHOD || f >= CTA) return null;
  const k = snap((f - METHOD) / 10);
  const out = clamp((f - (CTA - 6)) / 6, 0, 1);
  const col = (title: string, color: string, items: string[], delay: number) => (
    <div style={{ flex: 1, opacity: snap((f - METHOD - delay) / 10), transform: `translateY(${(1 - snap((f - METHOD - delay) / 10)) * 30}px)` }}>
      <div style={{ fontSize: 48, fontWeight: 900, color, marginBottom: 22 }}>{title}</div>
      {items.map((t, i) => (
        <div key={i} style={{ fontSize: 34, fontWeight: 700, color: "rgba(241,245,249,0.92)", marginBottom: 16, lineHeight: 1.35 }}>
          · {t}
        </div>
      ))}
    </div>
  );
  return (
    <div style={{ position: "absolute", inset: 0, zIndex: 70, fontFamily: FONT, background: C.bg, opacity: k * (1 - out) }}>
      <div style={{ position: "absolute", left: 150, right: 150, top: 200, display: "flex", gap: 120 }}>
        {col("怎么算的", C.cyan, [
          "路网：© OpenStreetMap contributors",
          "分时拥堵：BPR 模型 + 高德分时延时曲线",
          `校验：5 条走廊 140 个实测点，误差 ${MANIFEST.validation_mape}%`,
          "指标：30 个起点 × 24 小时，1 小时驾车可达面积",
        ], 0)}
        {col("局限", C.orange, ["模型推演，不是实时路况", "不含停车、找车位、步行接驳", "单个起点不代表整个片区"], 8)}
      </div>
    </div>
  );
};

export const P6Finale: React.FC = () => {
  const f = useCurrentFrame() + START;
  const fade = clamp((f - FADE) / (END - FADE - 40), 0, 1);
  const inDream = f >= DREAM1 && f < METHOD;

  return (
    <div style={{ position: "absolute", inset: 0, background: C.bg, overflow: "hidden" }}>
      <Montage f={f} />

      {/* 梦想段：国贸凌晨的一小时，暗金色慢慢铺开 */}
      {f >= DREAM2 && f < METHOD + 10 && (
        <div style={{ position: "absolute", inset: 0, opacity: 0.55 * clamp((f - DREAM2) / 10, 0, 1) * (1 - clamp((f - METHOD) / 10, 0, 1)) }}>
          <CWStage
            manifest={MANIFEST}
            origin={GUOMAO}
            hour={3}
            spreadMin={60 * clamp((f - DREAM2) / 140, 0, 1)}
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
          <Slam f={f} at={DREAM2} out={METHOD - 6} size={120} glow={C.gold} color={C.gold} rgb={24}>
            早八一小时，能到国贸。
          </Slam>
        </>
      )}
      <MethodCard f={f} />

      {f >= CTA && (
        <div style={{ position: "absolute", inset: 0, zIndex: 72, background: C.bg, opacity: 1 - fade }}>
          <Slam f={f} at={CTA} size={130} y={-90} glow={C.white}>
            你家通勤要多久？
          </Slam>
          <Slam f={f} at={CTA + 14} size={64} y={70} color={C.gold} rgb={0} from={1.25}>
            评论区报上起点和终点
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
      <Shockwave f={f} at={LOGO} color={C.white} maxR={900} />
      <Flash f={f} hits={[DREAM2, LOGO]} max={0.5} />
      <Flash f={f} hits={SEGS.map((_, i) => shrinkAt(i))} color="#FF2A55" max={0.18} />
      <Grain f={f} />
    </div>
  );
};
