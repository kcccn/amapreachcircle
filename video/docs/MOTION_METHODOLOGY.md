# High-Density Word-Driven Documentary Motion Methodology

A reusable production standard and component architecture for data-driven documentary essays (EP01 Beijing, EP02+, and future episodes). Designed to sustain effortless viewer attention through high-frequency, word-synchronized micro-choreography while preserving cinematic documentary breathing room.

---

## The 6 Core Laws

### 1. The 2.5-Second Visual Heartbeat (2.5 秒视觉心跳法则)
- **Hard Rule**: While voiceover is active, no screen state may remain visually static (or limited to a single slow camera drift) for more than **2.5 seconds**.
- **Word-Level Beat Sheet**: Every voiceover clip (`words[]`) is decomposed into semantic micro-beats (clauses, numbers, listed items, contrasts, pivots) every `1.5–2.5s`. Each beat binds to a concrete visual transition (`reveal | highlight | transform | compare | spotlight | dim-focus`).

### 2. Dual-Layer Canvas Architecture (双层画布架构)
- **Layer 1 — World Layer**: 2.5D dark documentary map / real-world footage. Carries spatial truth, scale, and atmosphere.
- **Layer 2 — Editorial Motion Layer**: Reusable spring-physics infographic primitives (`video/src/motion/primitives.tsx`). Carries high-frequency cognitive feedback (`1.5–2.5s` heartbeat).
- **Focus Dimming**: When Layer 2 takes center stage (explaining a concept or comparing metrics), Layer 1 softly dims/desaturates (`brightness ~0.55`) and smoothly restores when Layer 2 retracts.

### 3. Persistent Spatial Memory & Morphing (空间记忆与共享元素变形)
- **Chapter Rail**: Persistent, subtle top-left chapter breadcrumb (`01 · 尺度`, `02 · 呼吸`, `03 · 方向`, `04 · 生活`, `05 · 你的城市`) anchors viewer orientation without heavy HUD clutter.
- **Active vs. Context Dimming**: When presenting N options, steps, or landmarks (`20/35/60 min`, `国贸/望京/金融街`, `早/午/晚高峰`), keep all items visible on a compact rail; **spring-highlight the active item at 100%** and **dim inactive context to 25–30%**.

### 4. Reusable Atomic Motion Primitives (`video/src/motion/`)
All scenes compose from a shared, word-timestamp-driven spring-physics primitive library instead of one-off JSX hacks:
1. `ChapterRail` — Persistent top-left chapter orientation breadcrumb
2. `WordStaggerPills` — Sequential pill/chip highlight firing on exact spoken word timestamps (dims previous items cleanly)
3. `CompareBarCard` — Spring-animated horizontal bar comparison for any two metrics (area, distance, time)
4. `StepMemoryRail` — Persistent multi-step anchor rail with spring active state
5. `DiagramModal` — Frosted dark glass explainer modal with dim backdrop (e.g., isochrone ripples, model concepts)
6. `MetricTicker` — Elastic numeric stat + live ratio/percentage progress bar
7. `EditorialTagCard` — Understated cinema card for concrete life/humanist examples

### 5. Short-Beat Subtitles, Tight Non-Dramatic Gaps & Tactile Micro-SFX
- **Subtitles**: Split into **6–12 character** visual phrases (`MAX_SUB_CHARS = 12`) so subtitle flips align with micro-motion beats and read effortlessly in one glance.
- **Pacing**: Non-dramatic inter-clip gaps tighten to **`0.35–0.55s`**. Longer pauses (`>= 1.2s`) are reserved strictly for intentional emotional or visual-observation peaks.
- **Tactile Micro-SFX**: Subtle, low-level tactile cues (`callout_tick`, `pulse_start`) mark key spring reveals and comparisons without ever sounding noisy or jarring.

### 6. The 80 / 20 Density-to-Breath Ratio (80/20 密度呼吸配比)
- **80% Analytical / Narrative Passages**: Strict `1.5–2.5s` visual heartbeat via Dual-Layer choreography.
- **20% Emotional / Wonder Peaks**: Intentionally retract Layer 2 to let the 2.5D map + swelled music + deliberate silence carry pure cinematic resonance (e.g., 24h city breathing observation window, midnight blue beat, closing credits).
