import React from "react";
import { AbsoluteFill, Sequence, interpolate, useCurrentFrame } from "remotion";
import type { MapPalette } from "../components/SpreadingIsochrone";
import type { Ranking } from "../types";
import { shortName } from "../logic/names";
import { SpreadingIsochrone } from "../components/SpreadingIsochrone";
import { ACCENT, BG } from "../v2/chrome";
import { sec2f, SECTIONS } from "../v2/timing";

const FLASH: Array<{ code: string; palette: MapPalette }> = [
  { code: "440700", palette: "gold" },
  { code: "330900", palette: "cyan" },
  { code: "532900", palette: "crimson" },
  { code: "653100", palette: "crimson" },
  { code: "540100", palette: "crimson" },
  { code: "440100", palette: "cyan" },
  { code: "500100", palette: "crimson" },
  { code: "510100", palette: "emerald" },
];

/** 第五章 · 尾声升华：60 分钟最终态剪影柔和叠化，隐藏全部 HUD。 */
export const V2E_Coda: React.FC<{ data: Ranking }> = ({ data }) => {
  const sec = SECTIONS.V2_E;
  const byCode = (code: string) => data.cities.find((c) => c.adcode === code)!;

  const start = sec2f(0.3);
  const per = sec2f(2.35);
  const overlap = sec2f(0.45);
  const endCardAt = start + per * FLASH.length - overlap * (FLASH.length - 1);
  const names = FLASH.map((f) => shortName(byCode(f.code).name)).join(" · ");

  return (
    <AbsoluteFill style={{ background: BG, fontFamily: "'Noto Sans SC', Inter, sans-serif" }}>
      {FLASH.map((f, i) => {
        const from = start + i * per;
        const dur = per + overlap;
        return (
          <Sequence key={f.code} from={from} durationInFrames={dur}>
            <FlashCity code={f.code} palette={f.palette} dur={dur} />
          </Sequence>
        );
      })}

      <CodaLabel
        start={start}
        per={per}
        endCardAt={endCardAt}
        labels={FLASH.map((f) => shortName(byCode(f.code).name))}
      />

      <Sequence from={endCardAt} durationInFrames={sec.frames - endCardAt}>
        <EndCard names={names} total={sec.frames - endCardAt} />
      </Sequence>
    </AbsoluteFill>
  );
};

/** 左下角城市名：单独一层按当前城市显示，叠化时不会两座城名同时出现。 */
const CodaLabel: React.FC<{
  start: number;
  per: number;
  endCardAt: number;
  labels: string[];
}> = ({ start, per, endCardAt, labels }) => {
  const frame = useCurrentFrame();
  if (frame < start || frame >= endCardAt) return null;
  const i = Math.min(labels.length - 1, Math.floor((frame - start) / per));
  const local = frame - (start + i * per);
  const op = Math.min(
    interpolate(local, [0, 8], [0, 1], { extrapolateRight: "clamp" }),
    interpolate(local, [per - 14, per - 3], [1, 0], { extrapolateLeft: "clamp" })
  );
  return (
    <div
      style={{
        position: "absolute",
        left: 48,
        bottom: 150,
        opacity: op,
        color: "rgba(248,250,252,0.62)",
        fontSize: 24,
        letterSpacing: 4,
      }}
    >
      {labels[i]}
    </div>
  );
};

const FlashCity: React.FC<{
  code: string;
  palette: MapPalette;
  dur: number;
}> = ({ code, palette, dur }) => {
  const frame = useCurrentFrame();
  const fade = sec2f(0.45);
  const op = Math.min(
    interpolate(frame, [0, fade], [0, 1], { extrapolateRight: "clamp" }),
    interpolate(frame, [dur - fade, dur - 1], [1, 0], { extrapolateLeft: "clamp" })
  );
  const drift = interpolate(frame, [0, dur], [1.0, 1.045]);
  return (
    <AbsoluteFill style={{ background: BG, opacity: op, transform: `scale(${drift})` }}>
      <SpreadingIsochrone
        adcode={code}
        width={1920}
        height={1080}
        startFrame={0}
        endFrame={1}
        minutes={60}
        palette={palette}
        showHud={false}
      />
    </AbsoluteFill>
  );
};

const EndCard: React.FC<{ names: string; total: number }> = ({ names, total }) => {
  const frame = useCurrentFrame();
  const fin = interpolate(frame, [0, 24], [0, 1], { extrapolateRight: "clamp" });
  const fout = interpolate(frame, [total - 40, total - 1], [1, 0], { extrapolateLeft: "clamp" });
  const op = Math.min(fin, fout);
  return (
    <AbsoluteFill style={{ background: BG, alignItems: "center", justifyContent: "center" }}>
      <div style={{ opacity: op, textAlign: "center" }}>
        <div style={{ color: "#F8FAFC", fontSize: 66, fontWeight: 800, letterSpacing: 6 }}>
          每一座城市的地理指纹
        </div>
        <div
          style={{
            height: 2,
            width: 520,
            margin: "32px auto 0",
            background: `linear-gradient(90deg, transparent, ${ACCENT.gold}, transparent)`,
          }}
        />
        <div style={{ color: "rgba(248,250,252,0.6)", fontSize: 26, marginTop: 30, letterSpacing: 3 }}>
          圈有大有小，装下的都是同样的六十分钟
        </div>
        <div style={{ color: "rgba(248,250,252,0.34)", fontSize: 19, marginTop: 46, letterSpacing: 4 }}>
          {names}
        </div>
      </div>
    </AbsoluteFill>
  );
};
