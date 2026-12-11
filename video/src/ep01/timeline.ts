import rawTimeline from "../data/ep01_timeline_clips.json";

export const FPS = 30;
export const FINAL_HOLD_SEC = 2.0;

export type WordTiming = {
  word: string;
  startTime: number;
  endTime: number;
};

export type RawClip = {
  id: string;
  section_id: SectionId;
  file: string;
  duration_sec: number;
  default_gap_after_sec: number;
  text: string;
  words: WordTiming[];
};

export type SectionId =
  | "sec_01a"
  | "sec_01b"
  | "sec_02"
  | "sec_03a"
  | "sec_03b"
  | "sec_04a"
  | "sec_04b"
  | "sec_05";

export type ActId = "act_01" | "act_02" | "act_03" | "act_04" | "act_05";

/** 尾声不再承诺下期，剔除下期预告三句 */
const EXCLUDED_CLIPS = new Set(["sec_05_04", "sec_05_05", "sec_05_06"]);

/** 可按剪辑节奏覆写任意单句后面的气口时长（秒），零重剪音频 */
export const GAP_OVERRIDES: Partial<Record<string, number>> = {
  sec_01b_02: 1.25, // 给观众多 0.1s 消化 237 km²
  sec_01b_03: 0.95, // “每个小时都在变。” -> “所以……” 精准 ~1.4s 戏剧气口
  sec_02_04: 7.5, // “把这一天从头到尾放一遍”后留出 7.5s 纯画面观察窗口，让观众先亲眼看完完整 24h 呼吸再进旁白总结
  sec_02_05: 2.8, // “就像——城市在呼吸。” 留足 ~4s 沉静余韵，让金句稳稳落住
  sec_04a_03: 1.75, // 留出完整一拍：先全图变蓝+低频膨胀，空一拍后再进“深夜，城市渐渐安静下来”
  sec_04b_04: 1.4, // 哲思高潮留白更从容
  sec_05_03: 5.5, // 互动网页说完后留出 5.5s 静默音乐 + 数据来源与致谢卡收尾
};

/** 镜头块（section）之间的呼吸转场时长（秒）：收紧常规切场消除拖沓，保留高潮留白 */
export const SECTION_TRANSITION_GAP: Record<SectionId, number> = {
  sec_01a: 0.75,
  sec_01b: 0.9,
  sec_02: 0.9,
  sec_03a: 0.4,
  sec_03b: 0.9,
  sec_04a: 0.95,
  sec_04b: 1.0,
  sec_05: 0.0,
};

export type ScheduledClip = {
  id: string;
  sectionId: SectionId;
  /** public/ 下的相对路径（给 staticFile 用） */
  audioSrc: string;
  text: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  gapAfterSec: number;
  startFrame: number;
  durationFrames: number;
  words: WordTiming[]; // 全局时间轴秒数
};

export type SubtitleSegment = {
  text: string;
  startSec: number;
  endSec: number;
  clipId: string;
  sectionId: SectionId;
};

export type SectionSpan = {
  id: SectionId;
  startSec: number;
  endSec: number;
  startFrame: number;
  endFrame: number;
  durationFrames: number;
};

export type ActSpan = {
  id: ActId;
  title: string;
  sections: SectionId[];
  startSec: number;
  endSec: number;
  startFrame: number;
  endFrame: number;
  durationFrames: number;
};

const PUNCT_BREAK = /[，。！？；：、——]/;

function splitClipToSubtitles(clip: ScheduledClip): SubtitleSegment[] {
  const words = clip.words;
  if (!words.length) {
    return [{ text: clip.text, startSec: clip.startSec, endSec: clip.endSec, clipId: clip.id, sectionId: clip.sectionId }];
  }

  // 先按标点切成自然意群
  const clauses: { text: string; startSec: number; endSec: number }[] = [];
  let buf = "";
  let s0: number | null = null;
  let e0 = clip.startSec;

  for (const w of words) {
    const ch = w.word;
    const isPunct = PUNCT_BREAK.test(ch) && ch !== "——";
    if (!isPunct && s0 === null) s0 = w.startTime;
    if (!isPunct) e0 = Math.max(e0, w.endTime);

    if (isPunct) {
      const cleaned = buf.trim();
      if (cleaned) {
        clauses.push({ text: cleaned, startSec: s0 ?? clip.startSec, endSec: e0 });
      }
      buf = "";
      s0 = null;
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) {
    clauses.push({ text: buf.trim(), startSec: s0 ?? clip.startSec, endSec: e0 });
  }

  // 高密度短字幕（总长 <= 13 字）：一眼扫完，与 1.5–2.5s 画面微动效同频切屏
  const merged: SubtitleSegment[] = [];
  for (const c of clauses) {
    const prev = merged[merged.length - 1];
    if (prev && prev.text.length + c.text.length + 1 <= 13 && c.startSec - prev.endSec < 0.55) {
      prev.text = `${prev.text}  ${c.text}`;
      prev.endSec = c.endSec;
    } else {
      merged.push({
        text: c.text,
        startSec: c.startSec,
        endSec: c.endSec,
        clipId: clip.id,
        sectionId: clip.sectionId,
      });
    }
  }
  return merged;
}

function buildTimeline() {
  const rawClips = (rawTimeline as unknown as { clips: RawClip[] }).clips.filter((c) => !EXCLUDED_CLIPS.has(c.id));
  const clips: ScheduledClip[] = [];
  const sectionBounds = new Map<SectionId, { startSec: number; endSec: number }>();

  let cursor = 0;
  let prevSection: SectionId | null = null;

  for (const rc of rawClips) {
    if (prevSection && rc.section_id !== prevSection) {
      cursor += SECTION_TRANSITION_GAP[prevSection] ?? 1.2;
    }
    const startSec = cursor;
    const endSec = startSec + rc.duration_sec;
    // 普通句间空白收紧至 <= 0.55s，刻意留白由 GAP_OVERRIDES 精准控制
    const gapAfterSec = GAP_OVERRIDES[rc.id] ?? Math.min(rc.default_gap_after_sec, 0.55);
    const audioSrc = rc.file.replace(/^video\/public\//, "");

    const globalWords: WordTiming[] = rc.words.map((w) => ({
      word: w.word,
      startTime: startSec + w.startTime,
      endTime: startSec + w.endTime,
    }));

    clips.push({
      id: rc.id,
      sectionId: rc.section_id,
      audioSrc,
      text: rc.text,
      startSec,
      endSec,
      durationSec: rc.duration_sec,
      gapAfterSec,
      startFrame: Math.round(startSec * FPS),
      durationFrames: Math.max(1, Math.ceil(rc.duration_sec * FPS)),
      words: globalWords,
    });

    const cur = sectionBounds.get(rc.section_id);
    if (!cur) {
      sectionBounds.set(rc.section_id, { startSec, endSec: endSec + gapAfterSec });
    } else {
      cur.endSec = endSec + gapAfterSec;
    }

    cursor = endSec + gapAfterSec;
    prevSection = rc.section_id;
  }

  const totalSec = cursor + FINAL_HOLD_SEC;
  const totalFrames = Math.ceil(totalSec * FPS);

  const sections = {} as Record<SectionId, SectionSpan>;
  for (const [id, b] of sectionBounds.entries()) {
    const sf = Math.round(b.startSec * FPS);
    const ef = id === "sec_05" ? totalFrames : Math.round(b.endSec * FPS);
    sections[id] = {
      id,
      startSec: b.startSec,
      endSec: id === "sec_05" ? totalSec : b.endSec,
      startFrame: sf,
      endFrame: ef,
      durationFrames: Math.max(1, ef - sf),
    };
  }

  const actDefs: { id: ActId; title: string; sections: SectionId[] }[] = [
    { id: "act_01", title: "01 · 西单：凌晨三点与下午五点", sections: ["sec_01a", "sec_01b"] },
    { id: "act_02", title: "02 · 中关村：城市在呼吸", sections: ["sec_02"] },
    { id: "act_03", title: "03 · 天通苑：早八点的不对称边界", sections: ["sec_03a", "sec_03b"] },
    { id: "act_04", title: "04 · 归途与深夜：最广阔的北京", sections: ["sec_04a", "sec_04b"] },
    { id: "act_05", title: "05 · 你的北京", sections: ["sec_05"] },
  ];

  const acts = {} as Record<ActId, ActSpan>;
  for (let i = 0; i < actDefs.length; i++) {
    const def = actDefs[i];
    const nextDef = actDefs[i + 1];
    const startSec = sections[def.sections[0]].startSec;
    const endSec = nextDef ? sections[nextDef.sections[0]].startSec : totalSec;
    const startFrame = Math.round(startSec * FPS);
    const endFrame = nextDef ? Math.round(endSec * FPS) : totalFrames;
    acts[def.id] = {
      id: def.id,
      title: def.title,
      sections: def.sections,
      startSec,
      endSec,
      startFrame,
      endFrame,
      durationFrames: Math.max(1, endFrame - startFrame),
    };
  }

  const subtitles = clips.flatMap(splitClipToSubtitles);
  const clipById = Object.fromEntries(clips.map((c) => [c.id, c])) as Record<string, ScheduledClip>;

  return { clips, clipById, sections, acts, subtitles, totalSec, totalFrames };
}

export const TIMELINE = buildTimeline();
export const EP01_TOTAL_FRAMES = TIMELINE.totalFrames;
export const EP01_TOTAL_SEC = TIMELINE.totalSec;
