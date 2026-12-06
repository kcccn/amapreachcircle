import React, { useMemo } from "react";
import { AbsoluteFill, Sequence } from "remotion";
import type { Ranking } from "../types";
import { ACCENT, BG, ChapterCard } from "../v2/chrome";
import { CityShot, SilhouetteTeaser } from "../v2/CityShot";
import { evenSlots, mentionSlots, SECTIONS, sec2f } from "../v2/timing";
import { cityMap, type TourConfig } from "../v2/tourConfig";
import { shortName } from "../logic/names";

/** 第三章 · 41 城全屏巡礼（每组：转场卡 → 60 分钟剪影快闪 → 逐城蔓延）。 */
export const V2C_Tour: React.FC<{ data: Ranking; config: TourConfig }> = ({ data, config }) => {
  const sec = SECTIONS[config.section];
  if (!sec) throw new Error(`缺少 timing 段落 ${config.section}`);
  const cities = useMemo(() => cityMap(data), [data]);
  const accent = ACCENT[config.palette];

  const cardEnd = config.cardFrames / 30;
  const tourStart = sec.lines[config.groups[0].line].rel_start;

  const slots = config.groups.flatMap((g) => {
    const names = g.codes.map((code) => shortName(cities.get(code)!.name));
    const ss = mentionSlots(sec, g.line, names);
    return g.codes.map((code, i) => ({ code, slot: ss[i], note: g.notes?.[code] }));
  });

  return (
    <AbsoluteFill style={{ background: BG }}>
      <Sequence from={0} durationInFrames={config.cardFrames}>
        <ChapterCard
          title={config.chapterTitle}
          subtitle={config.chapterSubtitle}
          kicker={config.kicker}
          accent={accent}
          durationInFrames={config.cardFrames}
        />
      </Sequence>

      {config.teaserCodes.map((code, i) => {
        const slot = evenSlots(cardEnd, tourStart, config.teaserCodes.length)[i];
        return (
          <Sequence key={`t-${code}`} from={slot.startF} durationInFrames={slot.frames}>
            <SilhouetteTeaser city={cities.get(code)!} slot={slot} palette={config.palette} />
          </Sequence>
        );
      })}

      {slots.map(({ code, slot, note }) => (
        <Sequence key={code} from={slot.startF} durationInFrames={slot.frames}>
          <CityShot
            city={cities.get(code)!}
            slot={slot}
            palette={config.palette}
            chapterLabel={config.chapterLabel}
            subtitle={note}
          />
        </Sequence>
      ))}

      {/* 极简进度：本章第几城（字幕安全区之上，右下） */}
      {slots.map(({ code, slot }, idx) => (
        <Sequence key={`p-${code}`} from={slot.startF} durationInFrames={slot.frames}>
          <div
            style={{
              position: "absolute",
              right: 48,
              bottom: 96,
              color: "rgba(248,250,252,0.5)",
              fontSize: 18,
              letterSpacing: 2,
              fontVariantNumeric: "tabular-nums",
              fontFamily: "Inter, 'Noto Sans SC', sans-serif",
            }}
          >
            {String(idx + 1).padStart(2, "0")} / {config.cityCount}
          </div>
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
