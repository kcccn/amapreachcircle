import React from "react";
import { AbsoluteFill, Sequence, interpolate, useCurrentFrame } from "remotion";
import type { Ranking } from "../types";
import { shortName } from "../logic/names";
import { SpreadingIsochrone } from "../components/SpreadingIsochrone";
import { ShanghaiOutlineOverlay, TopBottomVignette } from "../components/V2Chrome";
import { ACCENT, BG, CaptionPill, CityHeading } from "../v2/chrome";
import { sec2f, SECTIONS } from "../v2/timing";

const fourCodes = ["110100", "310100", "420100", "410100"];
const SAME_SCALE_MPP = 125;

/** 第一章 · 钩子：成都引入概念 → 北上汉郑同比例尺快切 → 第 1 名悬念（隐藏城名）。 */
export const V2A_Hook: React.FC<{ data: Ranking }> = ({ data }) => {
  const frame = useCurrentFrame();
  const sec = SECTIONS.V2_A;
  const byCode = (code: string) => data.cities.find((c) => c.adcode === code)!;
  const top1 = data.cities.find((c) => c.rank === 1)!;
  const shArea = Number(
    (data.meta.reference as { shanghai_area_km2?: number } | undefined)?.shanghai_area_km2 ?? 6340
  );

  const l0 = sec.lines[0];
  const l1 = sec.lines[1];
  const l2 = sec.lines[2];

  const chengduStart = sec2f(0.4);
  const chengduEnd = sec2f(l0.rel_start + l0.duration + l0.pause_after);

  const fourStart = sec2f(l1.rel_start);
  const fourEnd = sec2f(l1.rel_start + l1.duration + l1.pause_after);
  const perFour = (l1.duration + l1.pause_after) / 4;

  const topStart = sec2f(l2.rel_start);
  const topEnd = sec.frames;
  const topSpreadEnd = topStart + sec2f(6.2);

  return (
    <AbsoluteFill style={{ background: BG, fontFamily: "'Noto Sans SC', Inter, sans-serif" }}>
      {/* 成都：概念引入 */}
      <Sequence from={chengduStart} durationInFrames={chengduEnd - chengduStart}>
        <ChengduIntro spreadFrames={sec2f(8)} />
      </Sequence>

      {/* 北京 / 上海 / 武汉 / 郑州：同一物理比例尺全屏快切 */}
      {fourCodes.map((code, i) => {
        const s = fourStart + sec2f(i * perFour);
        const e = fourStart + sec2f((i + 1) * perFour);
        return (
          <Sequence key={code} from={s} durationInFrames={e - s}>
            <FastCutCity city={byCode(code)} spread={sec2f(1.7)} />
          </Sequence>
        );
      })}
      <Sequence from={fourStart} durationInFrames={fourEnd - fourStart}>
        <SameScaleBadge />
        <NoTopTenStamp atFrame={fourEnd - fourStart - sec2f(2.6)} />
      </Sequence>

      {/* 第 1 名：隐藏城名 + 上海全域虚线 */}
      <Sequence from={topStart} durationInFrames={topEnd - topStart}>
        <SpreadingIsochrone
          adcode={top1.adcode}
          width={1920}
          height={1080}
          startFrame={6}
          endFrame={6 + (topSpreadEnd - topStart)}
          displayMetersPerPixel={152}
          palette="gold"
          showHud={false}
        />
        <TopBottomVignette />
        <ShanghaiOutlineOverlay
          width={1920}
          height={1080}
          displayMetersPerPixel={152}
          opacity={interpolate(frame, [topStart + sec2f(7), topStart + sec2f(9)], [0, 0.9], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })}
        />
        <CityHeading
          rankText="第 1 名"
          hidden
          subtitle={`一小时开出 ${Math.round(top1.area_km2).toLocaleString("en-US")} km²，比整个上海市还大`}
          accent={ACCENT.gold}
        />
        <div style={{ position: "absolute", left: 48, bottom: 190, opacity: 0.85 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              color: "#38BDF8",
              fontSize: 20,
              fontWeight: 600,
              background: "rgba(10,14,22,0.72)",
              border: "1px solid rgba(56,189,248,0.4)",
              borderRadius: 10,
              padding: "8px 16px",
            }}
          >
            <span style={{ width: 26, borderTop: "3px dashed #38BDF8", display: "inline-block" }} />
            上海市全域行政区（同比例尺参照）
          </div>
        </div>
        <BridgeLine atFrame={sec2f(10.6)} />
      </Sequence>
    </AbsoluteFill>
  );
};

const ChengduIntro: React.FC<{ spreadFrames: number }> = ({ spreadFrames }) => {
  const frame = useCurrentFrame();
  const titleOp = interpolate(frame, [10, 30], [0, 1], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill>
      <SpreadingIsochrone
        adcode="510100"
        width={1920}
        height={1080}
        startFrame={6}
        endFrame={6 + spreadFrames}
        dynamicZoom
        palette="amber"
        showHud={false}
      />
      <TopBottomVignette />
      <div style={{ position: "absolute", top: 34, left: 48, opacity: titleOp }}>
        <div style={{ color: "#FFFFFF", fontSize: 54, fontWeight: 800, letterSpacing: 1 }}>
          开车 1 小时，能到的范围叫 <span style={{ color: ACCENT.amber }}>等时圈</span>
        </div>
        <div style={{ color: "rgba(248,250,252,0.75)", fontSize: 28, marginTop: 12 }}>
          圈越大，一小时能覆盖的陆地面积就越大
        </div>
      </div>
      <CaptionPill accent={ACCENT.amber} bottom={300}>
        示例：成都 · 0→60 分钟
      </CaptionPill>
    </AbsoluteFill>
  );
};

const FastCutCity: React.FC<{ city: Ranking["cities"][number]; spread: number }> = ({ city, spread }) => {
  const frame = useCurrentFrame();
  const op = interpolate(frame, [0, 4], [0, 1], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ background: BG, opacity: op }}>
      <SpreadingIsochrone
        adcode={city.adcode}
        width={1920}
        height={1080}
        startFrame={2}
        endFrame={2 + spread}
        displayMetersPerPixel={SAME_SCALE_MPP}
        palette="cyan"
        showHud={false}
      />
      <TopBottomVignette />
      <CityHeading city={city} accent={ACCENT.cyan} />
      <div
        style={{
          position: "absolute",
          left: 48,
          bottom: 170,
          color: ACCENT.cyan,
          fontSize: 40,
          fontWeight: 800,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {Math.round(city.area_km2).toLocaleString("en-US")}
        <span style={{ fontSize: 20, marginLeft: 8, color: "rgba(248,250,252,0.7)" }}>km²</span>
      </div>
    </AbsoluteFill>
  );
};

const SameScaleBadge: React.FC = () => (
  <div
    style={{
      position: "absolute",
      top: 40,
      right: 48,
      color: "rgba(248,250,252,0.75)",
      fontSize: 20,
      letterSpacing: 2,
      background: "rgba(10,14,22,0.7)",
      border: "1px solid rgba(248,250,252,0.18)",
      borderRadius: 999,
      padding: "6px 18px",
    }}
  >
    四城同一物理比例尺
  </div>
);

const NoTopTenStamp: React.FC<{ atFrame: number }> = ({ atFrame }) => {
  const frame = useCurrentFrame();
  const op = interpolate(frame, [atFrame, atFrame + 12], [0, 1], { extrapolateRight: "clamp" });
  const scale = interpolate(frame, [atFrame, atFrame + 14], [1.25, 1], { extrapolateRight: "clamp" });
  return (
    <div
      style={{
        position: "absolute",
        left: "50%",
        top: "50%",
        transform: `translate(-50%, -50%) scale(${scale})`,
        opacity: op,
        background: "rgba(8, 12, 20, 0.9)",
        border: "2px solid rgba(255, 120, 90, 0.85)",
        borderRadius: 14,
        padding: "16px 38px",
        color: "#FFFFFF",
        fontSize: 48,
        fontWeight: 800,
        letterSpacing: 3,
      }}
    >
      没有一个进前十
    </div>
  );
};

const BridgeLine: React.FC<{ atFrame: number }> = ({ atFrame }) => {
  const frame = useCurrentFrame();
  const op = interpolate(frame, [atFrame, atFrame + 14], [0, 1], { extrapolateRight: "clamp" });
  return (
    <div
      style={{
        position: "absolute",
        bottom: 200,
        left: "50%",
        transform: "translateX(-50%)",
        opacity: op,
        color: "rgba(248,250,252,0.92)",
        fontSize: 30,
        fontWeight: 700,
        background: "rgba(10,14,22,0.82)",
        border: `1px solid ${ACCENT.gold}66`,
        borderRadius: 12,
        padding: "10px 28px",
      }}
    >
      它为什么能赢？先说清楚怎么算
    </div>
  );
};
