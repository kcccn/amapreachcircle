import React from "react";
import { Audio, Sequence, staticFile, useCurrentFrame } from "remotion";
import { clamp } from "../../ep01/geo";
import { EP01_TOTAL_FRAMES, FPS, TIMELINE } from "../../ep01/timeline";
import { DocSubtitle } from "../../ep01/ui";
import { ChapterRail } from "../../motion/primitives";
import { Act01_Xidan } from "./Act01_Xidan";
import { Act02_Zhongguancun } from "./Act02_Zhongguancun";
import { Act03_Tiantongyuan } from "./Act03_Tiantongyuan";
import { Act04_EveningNight } from "./Act04_EveningNight";
import { Act05_Outro } from "./Act05_Outro";

type SfxEvent = {
  id: string;
  src: string;
  atSec: number;
  volume: number;
};

function buildSfxEvents(): SfxEvent[] {
  const c = TIMELINE.clipById;
  return [
    // Act 01：高频极克制 + 关键弹簧信息图微触点（tick 压低至 0.18 轻柔触感）
    { id: "sfx-01a-launch", src: "audio/ep01/sfx/pulse_start.mp3", atSec: c.sec_01a_02.startSec + 0.3, volume: 0.42 },
    { id: "sfx-01a-expand", src: "audio/ep01/sfx/breath_swell.mp3", atSec: c.sec_01a_02.startSec + 4.8, volume: 0.44 },
    { id: "sfx-01a-diagram", src: "audio/ep01/sfx/callout_tick.mp3", atSec: c.sec_01a_03.startSec + 0.1, volume: 0.20 },
    { id: "sfx-01b-shift", src: "audio/ep01/sfx/time_shift.mp3", atSec: c.sec_01b_01.startSec - 0.1, volume: 0.38 },
    // 严丝合缝踩在“缩到了二百三十七平方公里”落点：深沉低频重音 + 唯一 1 声通透顿悟共鸣
    { id: "sfx-01b-subdrop", src: "audio/ep01/sfx/sub_drop.mp3", atSec: c.sec_01b_02.startSec + 1.5, volume: 0.50 },
    { id: "sfx-01b-reveal", src: "audio/ep01/sfx/reveal_chime.mp3", atSec: c.sec_01b_02.startSec + 1.6, volume: 0.38 },
    // 严丝合缝踩在“大约是凌晨的三十八分之一”大拉远揭示瞬间：丝绒中低频空气流动
    { id: "sfx-01b-zoom", src: "audio/ep01/sfx/camera_whoosh.mp3", atSec: c.sec_01b_02.startSec + 2.9, volume: 0.46 },
    // 二环到六环年轮铺开 + 丝滑呼吸：用温暖厚重的丝绒低频膨胀，绝不用尖锐五声音阶
    { id: "sfx-01b-rings", src: "audio/ep01/sfx/breath_swell.mp3", atSec: c.sec_01b_03.startSec + 0.1, volume: 0.46 },
    // Act 02：丝绒镜头气流 + 深夜舒张低频呼吸膨胀
    { id: "sfx-02-whoosh", src: "audio/ep01/sfx/camera_whoosh.mp3", atSec: c.sec_02_01.startSec, volume: 0.36 },
    { id: "sfx-02-start", src: "audio/ep01/sfx/pulse_start.mp3", atSec: c.sec_02_04.startSec, volume: 0.36 },
    { id: "sfx-02-breath", src: "audio/ep01/sfx/breath_swell.mp3", atSec: c.sec_02_05.startSec + 4.4, volume: 0.46 },
    // Act 03：镜头推近气流 + 08:00 启音 + 三阶切换轻触点 + 阶梯推进丝绒低频膨胀
    { id: "sfx-03-whoosh", src: "audio/ep01/sfx/camera_whoosh.mp3", atSec: c.sec_03a_01.startSec, volume: 0.36 },
    { id: "sfx-03-launch", src: "audio/ep01/sfx/pulse_start.mp3", atSec: c.sec_03a_04.startSec, volume: 0.42 },
    { id: "sfx-03-spike", src: "audio/ep01/sfx/callout_tick.mp3", atSec: c.sec_03a_04.startSec + 4.2, volume: 0.20 },
    { id: "sfx-03-35m", src: "audio/ep01/sfx/camera_whoosh.mp3", atSec: c.sec_03b_01.startSec, volume: 0.38 },
    { id: "sfx-03-60m", src: "audio/ep01/sfx/breath_swell.mp3", atSec: c.sec_03b_02.startSec + 0.2, volume: 0.44 },
    // Act 04：归家气流 + 15min 启音 + “深夜，城市渐渐安静下来”全图变蓝瞬间精准卡点（纯浑厚低音膨胀，无高音）
    { id: "sfx-04-whoosh", src: "audio/ep01/sfx/camera_whoosh.mp3", atSec: c.sec_04a_01.startSec, volume: 0.34 },
    { id: "sfx-04-launch", src: "audio/ep01/sfx/pulse_start.mp3", atSec: c.sec_04a_02.startSec - 0.1, volume: 0.36 },
    { id: "sfx-04-night", src: "audio/ep01/sfx/breath_swell.mp3", atSec: c.sec_04a_04.startSec - 0.88, volume: 0.52 },
    // Act 05：轻盈切场 + 网页交互微触点
    { id: "sfx-05-glimpse", src: "audio/ep01/sfx/camera_whoosh.mp3", atSec: c.sec_05_01.startSec, volume: 0.32 },
    { id: "sfx-05-click", src: "audio/ep01/sfx/callout_tick.mp3", atSec: c.sec_05_03.startSec + 1.6, volume: 0.30 },
  ];
}

const SFX_EVENTS = buildSfxEvents();

/** 计算指定全局秒数处的人声活跃度（0=纯画面留白，1=旁白讲话中），用于智能闪避与留白情绪推高 */
function speechActivityAt(sec: number): number {
  const attack = 0.35; // 人声前 0.35s 提前柔和下压
  const release = 0.95; // 人声后 0.95s 平滑推高填满留白
  let active = 0;
  for (const clip of TIMELINE.clips) {
    if (sec < clip.startSec - attack) break;
    if (sec <= clip.endSec + release) {
      const aIn = clamp((sec - (clip.startSec - attack)) / attack, 0, 1);
      const aOut = clamp((clip.endSec + release - sec) / release, 0, 1);
      active = Math.max(active, Math.min(aIn, aOut));
    }
  }
  return active;
}

export const EP01_Beijing: React.FC = () => {
  const frame = useCurrentFrame();
  const globalSec = frame / FPS;
  const acts = TIMELINE.acts;

  // 底部网页进度条已移除：裸字电影字幕稳稳落在底边渐变黄金位置（第 2 幕避开 24h 曲线）
  const subBottom =
    globalSec >= acts.act_02.startSec && globalSec < acts.act_03.startSec
      ? 142
      : globalSec >= acts.act_05.startSec
      ? 62
      : 54;

  // 双配乐无缝交叉淡化（第 1/4/5 幕：钢琴弦乐 bgm_cinema；第 2-3 幕：极简律动脉冲 bgm_pulse）+ 人声自动闪避与留白推高
  const pulseMixAt = (sec: number) => {
    const inP = clamp((sec - (acts.act_02.startSec - 0.8)) / 2.6, 0, 1);
    const outP = clamp((acts.act_04.startSec + 1.2 - sec) / 3.0, 0, 1);
    return Math.min(inP, outP);
  };
  const masterBgmGain = (f: number) => {
    const sec = f / FPS;
    const fadeIn = clamp(f / (FPS * 2.2), 0, 1);
    const fadeOut = clamp((EP01_TOTAL_FRAMES - f) / (FPS * 3.4), 0, 1);
    const duck = speechActivityAt(sec);
    // 有人声时压低至 0.145 保通透，无旁白留白处推高至 0.30 托起电影情绪！
    const dyn = 0.30 - 0.155 * duck;
    return dyn * fadeIn * fadeOut;
  };

  return (
    <div style={{ position: "relative", width: 1920, height: 1080, background: "#060B16", overflow: "hidden" }}>
      {/* 1A. 主配乐：电影级钢琴弦乐（第 1 幕开场 + 第 4-5 幕深夜哲思与收尾，自动闪避+留白推高） */}
      <Audio
        src={staticFile("audio/ep01/bgm_cinema.mp3")}
        volume={(f) => masterBgmGain(f) * (1 - pulseMixAt(f / FPS))}
      />

      {/* 1B. 中段配乐：极简纪录片律动脉冲（第 2 幕城市呼吸 + 第 3 幕早高峰天通苑，2.6s 无缝交叉淡入淡出） */}
      <Sequence from={Math.max(0, acts.act_02.startFrame - FPS)} durationInFrames={acts.act_02.durationFrames + acts.act_03.durationFrames + FPS * 3}>
        <Audio
          src={staticFile("audio/ep01/bgm_pulse.mp3")}
          volume={(localF) => {
            const globalF = Math.max(0, acts.act_02.startFrame - FPS) + localF;
            return masterBgmGain(globalF) * pulseMixAt(globalF / FPS) * 0.92;
          }}
        />
      </Sequence>

      {/* 2. 城市深夜空间微氛围底噪（赋予画面“在场感”，绝不喧宾夺主） */}
      <Sequence from={0} durationInFrames={acts.act_01.durationFrames}>
        <Audio
          src={staticFile("audio/ep01/sfx/night_ambience.mp3")}
          volume={(f) => 0.08 * clamp(f / (FPS * 1.5), 0, 1) * clamp((acts.act_01.durationFrames - f) / (FPS * 2.0), 0, 1)}
        />
      </Sequence>
      <Sequence from={acts.act_04.startFrame} durationInFrames={acts.act_04.durationFrames}>
        <Audio
          src={staticFile("audio/ep01/sfx/night_ambience.mp3")}
          volume={(f) => 0.07 * clamp(f / (FPS * 2.0), 0, 1) * clamp((acts.act_04.durationFrames - f) / (FPS * 2.5), 0, 1)}
        />
      </Sequence>

      {/* 3. 35 条句级无损可拖拽配音轴 */}
      {TIMELINE.clips.map((clip) => (
        <Sequence
          key={clip.id}
          from={clip.startFrame}
          durationInFrames={clip.durationFrames + 6}
        >
          <Audio src={staticFile(clip.audioSrc)} volume={1.0} />
        </Sequence>
      ))}

      {/* 4. Freesound CC0 真实分层音效 */}
      {SFX_EVENTS.map((ev) => (
        <Sequence key={ev.id} from={Math.max(0, Math.round(ev.atSec * FPS))} durationInFrames={FPS * 5}>
          <Audio src={staticFile(ev.src)} volume={ev.volume} />
        </Sequence>
      ))}

      {/* 5. 五大幕视觉画面（每幕首尾带 0.65s 电影柔暗叠化，消除硬切突兀感） */}
      {(() => {
        const fadeFrames = Math.round(FPS * 0.65);
        const actOpacity = (start: number, dur: number, isFirst = false, isLast = false) => {
          const localF = frame - start;
          const inA = isFirst ? 1 : clamp(localF / fadeFrames, 0, 1);
          const outA = isLast ? 1 : clamp((dur - localF) / fadeFrames, 0, 1);
          return Math.min(inA, outA);
        };
        return (
          <>
            <Sequence from={acts.act_01.startFrame} durationInFrames={acts.act_01.durationFrames}>
              <div style={{ position: "absolute", inset: 0, opacity: actOpacity(acts.act_01.startFrame, acts.act_01.durationFrames, true, false) }}>
                <Act01_Xidan />
              </div>
            </Sequence>
            <Sequence from={acts.act_02.startFrame} durationInFrames={acts.act_02.durationFrames}>
              <div style={{ position: "absolute", inset: 0, opacity: actOpacity(acts.act_02.startFrame, acts.act_02.durationFrames) }}>
                <Act02_Zhongguancun />
              </div>
            </Sequence>
            <Sequence from={acts.act_03.startFrame} durationInFrames={acts.act_03.durationFrames}>
              <div style={{ position: "absolute", inset: 0, opacity: actOpacity(acts.act_03.startFrame, acts.act_03.durationFrames) }}>
                <Act03_Tiantongyuan />
              </div>
            </Sequence>
            <Sequence from={acts.act_04.startFrame} durationInFrames={acts.act_04.durationFrames}>
              <div style={{ position: "absolute", inset: 0, opacity: actOpacity(acts.act_04.startFrame, acts.act_04.durationFrames) }}>
                <Act04_EveningNight />
              </div>
            </Sequence>
            <Sequence from={acts.act_05.startFrame} durationInFrames={acts.act_05.durationFrames}>
              <div style={{ position: "absolute", inset: 0, opacity: actOpacity(acts.act_05.startFrame, acts.act_05.durationFrames, false, true) }}>
                <Act05_Outro />
              </div>
            </Sequence>
          </>
        );
      })()}

      {/* 6. 常驻轻盈章节面包屑（空间记忆锚点，片尾数据卡退场） */}
      {(() => {
        const ch =
          globalSec < acts.act_02.startSec
            ? { idx: "01", label: "尺度 · 西单", accent: "#38bdf8" }
            : globalSec < acts.act_03.startSec
            ? { idx: "02", label: "呼吸 · 中关村", accent: "#f59e0b" }
            : globalSec < acts.act_04.startSec
            ? { idx: "03", label: "方向 · 天通苑", accent: "#f86874" }
            : globalSec < acts.act_05.startSec
            ? { idx: "04", label: "生活 · 归途与深夜", accent: "#a78bfa" }
            : { idx: "05", label: "你的北京", accent: "#38bdf8" };
        const endFade = clamp((TIMELINE.clipById.sec_05_03.endSec + 0.3 - globalSec) / 0.6, 0, 1);
        const startFade = clamp((globalSec - 0.5) / 0.6, 0, 1);
        // 第 5 幕网页演示期间避让左上角网页胶囊按钮
        const webHide = globalSec >= acts.act_05.startSec + 3.2 ? 0 : 1;
        return <ChapterRail index={ch.idx} label={ch.label} accent={ch.accent} opacity={startFade * endFade * webHide} />;
      })()}

      {/* 7. 全局电影裸字字幕层 */}
      <DocSubtitle segments={TIMELINE.subtitles} globalSec={globalSec} bottom={subBottom} />
    </div>
  );
};

/** 第 1 幕独立预览（v2 电影级 HUD + 裸字字幕 + 2.32× 特写五环 + 丰满声景） */
export const EP01_Act01Preview: React.FC = () => {
  const frame = useCurrentFrame();
  const globalSec = frame / FPS;
  const act1 = TIMELINE.acts.act_01;
  const act1Clips = TIMELINE.clips.filter((c) => c.sectionId === "sec_01a" || c.sectionId === "sec_01b");
  const act1Sfx = SFX_EVENTS.filter((e) => e.atSec < act1.endSec);

  return (
    <div style={{ position: "relative", width: 1920, height: 1080, background: "#060B16", overflow: "hidden" }}>
      <Audio
        src={staticFile("audio/ep01/bgm_cinema.mp3")}
        volume={(f) => {
          const fadeIn = clamp(f / (FPS * 2.0), 0, 1);
          const fadeOut = clamp((act1.durationFrames - f) / (FPS * 1.8), 0, 1);
          return 0.19 * fadeIn * fadeOut;
        }}
      />
      <Audio
        src={staticFile("audio/ep01/sfx/night_ambience.mp3")}
        volume={(f) => 0.08 * clamp(f / (FPS * 1.5), 0, 1) * clamp((act1.durationFrames - f) / (FPS * 1.8), 0, 1)}
      />
      {act1Clips.map((clip) => (
        <Sequence key={clip.id} from={clip.startFrame} durationInFrames={clip.durationFrames + 6}>
          <Audio src={staticFile(clip.audioSrc)} volume={1.0} />
        </Sequence>
      ))}
      {act1Sfx.map((ev) => (
        <Sequence key={ev.id} from={Math.max(0, Math.round(ev.atSec * FPS))} durationInFrames={FPS * 5}>
          <Audio src={staticFile(ev.src)} volume={ev.volume} />
        </Sequence>
      ))}
      <Act01_Xidan />
      <DocSubtitle segments={TIMELINE.subtitles} globalSec={globalSec} bottom={54} />
    </div>
  );
};
