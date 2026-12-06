import React from "react";
import { AbsoluteFill, Sequence, interpolate, useCurrentFrame } from "remotion";
import type { City, Ranking } from "../types";
import { shortName, shortProvince } from "../logic/names";
import { SpreadingIsochrone } from "../components/SpreadingIsochrone";
import { ShanghaiOutlineOverlay, TopBottomVignette } from "../components/V2Chrome";
import { ACCENT, BG, ChapterCard, CityHeading } from "../v2/chrome";
import { CityShot } from "../v2/CityShot";
import { mentionSlots, sec2f, SECTIONS } from "../v2/timing";

const NOTES: Record<number, string> = {
  10: "贺兰山东麓 · 黄河西岸 · 宁夏平原北端",
  9: "紧贴太湖与长江南岸 · 吃尽苏南密集高速网红利",
  8: "松花江畔的松嫩平原",
  7: "四川盆地成渝高速走廊核心",
  6: "科尔沁草原东缘 · 地势极平 · 干线笔直",
  5: "全国前十里唯一的省会首府 · 邕江穿城 · 高速向四周放射",
  4: "松嫩平原黑土地上的笔直纵深",
  3: "豫东一马平川的黄淮平原",
  2: "太行山东麓 · 华北平原通道",
  1: "珠三角西岸平原 · 多方向快速接入高速网",
};

/** 第四章 · 全国前十倒序压轴。 */
export const V2D_TopTen: React.FC<{ data: Ranking }> = ({ data }) => {
  const sec = SECTIONS.V2_D;
  const top10 = [...data.cities].sort((a, b) => a.rank - b.rank).slice(0, 10);
  const byRank = (r: number) => top10.find((c) => c.rank === r)!;

  const nm = (c: City) => shortName(c.name);
  const l1 = mentionSlots(sec, 1, [10, 9, 8, 7, 6].map((r) => nm(byRank(r))));
  const l2 = mentionSlots(sec, 2, [nm(byRank(5))]);
  const l3 = mentionSlots(sec, 3, [nm(byRank(4))]);
  const l4 = mentionSlots(sec, 4, [3, 2].map((r) => nm(byRank(r))));
  const l5 = mentionSlots(sec, 5, [nm(byRank(1))]);

  const introEnd = sec2f(sec.lines[1].rel_start);
  const rank1 = byRank(1);
  const rank1Slot = l5[0];
  const shArea = Number(
    (data.meta.reference as { shanghai_area_km2?: number } | undefined)?.shanghai_area_km2 ?? 6340.5
  );

  return (
    <AbsoluteFill style={{ background: BG }}>
      <Sequence from={0} durationInFrames={introEnd}>
        <ChapterCard
          title="全国前十"
          subtitle="从第十名倒序揭晓"
          kicker="04"
          accent={ACCENT.gold}
          durationInFrames={introEnd}
        />
      </Sequence>

      {[10, 9, 8, 7, 6].map((r, i) => (
        <Sequence key={r} from={l1[i].startF} durationInFrames={l1[i].frames}>
          <CityShot
            city={byRank(r)}
            slot={l1[i]}
            palette="gold"
            chapterLabel="04 · 全国前十"
            subtitle={NOTES[r]}
          />
        </Sequence>
      ))}

      <Sequence from={l2[0].startF} durationInFrames={l2[0].frames}>
        <CityShot
          city={byRank(5)}
          slot={l2[0]}
          palette="gold"
          chapterLabel="04 · 全国前十"
          subtitle={NOTES[5]}
        >
          <div
            style={{
              position: "absolute",
              top: 134,
              left: 48,
              display: "flex",
              alignItems: "center",
              gap: 10,
              background: "rgba(10,14,22,0.72)",
              border: `1px solid ${ACCENT.gold}66`,
              borderRadius: 999,
              padding: "6px 18px",
              color: ACCENT.gold,
              fontSize: 20,
              fontWeight: 700,
              fontFamily: "'Noto Sans SC', Inter, sans-serif",
            }}
          >
            前十唯一省会首府
          </div>
        </CityShot>
      </Sequence>

      <Sequence from={l3[0].startF} durationInFrames={l3[0].frames}>
        <CityShot
          city={byRank(4)}
          slot={l3[0]}
          palette="gold"
          chapterLabel="04 · 全国前十"
          subtitle={NOTES[4]}
        />
      </Sequence>

      {[3, 2].map((r, i) => (
        <Sequence key={r} from={l4[i].startF} durationInFrames={l4[i].frames}>
          <CityShot
            city={byRank(r)}
            slot={l4[i]}
            palette="gold"
            chapterLabel="04 · 全国前十"
            subtitle={NOTES[r]}
          />
        </Sequence>
      ))}

      <Sequence from={rank1Slot.startF} durationInFrames={rank1Slot.frames}>
        <Rank1Scene city={rank1} slot={rank1Slot} top10={top10} shArea={shArea} />
      </Sequence>
    </AbsoluteFill>
  );
};

const Rank1Scene: React.FC<{
  city: City;
  slot: { startF: number; endF: number; frames: number };
  top10: City[];
  shArea: number;
}> = ({ city, slot, top10, shArea }) => {
  const frame = useCurrentFrame();
  const shOp = interpolate(frame, [sec2f(6.4), sec2f(8.4)], [0, 0.9], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const listOp = interpolate(frame, [slot.frames - sec2f(4.2), slot.frames - sec2f(2.6)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ background: BG, fontFamily: "'Noto Sans SC', Inter, sans-serif" }}>
      <SpreadingIsochrone
        adcode={city.adcode}
        width={1920}
        height={1080}
        startFrame={8}
        endFrame={8 + sec2f(5.5)}
        displayMetersPerPixel={152}
        palette="gold"
        chapterLabel="04 · 全国前十"
      />
      <ShanghaiOutlineOverlay width={1920} height={1080} displayMetersPerPixel={152} opacity={shOp} />
      <TopBottomVignette />
      <CityHeading
        city={city}
        subtitle={`全国第一 · 约为上海市全域的 ${(city.area_km2 / shArea).toFixed(2)} 倍`}
        accent={ACCENT.gold}
      />

      <div
        style={{
          position: "absolute",
          right: 48,
          top: 130,
          width: 392,
          opacity: listOp,
          background: "rgba(8, 12, 20, 0.9)",
          border: `1px solid ${ACCENT.gold}55`,
          borderRadius: 16,
          padding: "18px 22px",
        }}
      >
        <div style={{ color: ACCENT.gold, fontSize: 21, fontWeight: 800, letterSpacing: 2, marginBottom: 12 }}>
          全国前十名
        </div>
        {top10.map((c) => (
          <div
            key={c.adcode}
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
              padding: "5px 0",
              borderBottom: "1px solid rgba(255,255,255,0.07)",
              color: c.rank === 1 ? ACCENT.gold : "#FFFFFF",
              fontWeight: c.rank <= 3 ? 700 : 400,
              fontSize: 20,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            <span>
              {String(c.rank).padStart(2, " ")}. {shortName(c.name)}
              <span style={{ fontSize: 14, opacity: 0.55, marginLeft: 8 }}>
                {shortProvince(c.province)}
              </span>
            </span>
            <span>{Math.round(c.area_km2).toLocaleString("en-US")}</span>
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};
