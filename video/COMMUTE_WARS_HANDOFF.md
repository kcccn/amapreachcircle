# 《北京通勤大作战》（CommuteWars）视频制作交接文档

> 供 Claude 接手继续精修与渲染。文档涵盖锁定剧本、实算数据、音频节拍管线、当前代码架构、已知痛点及本地开发/渲染工作流。

---

## 1. 项目定位与已锁定规格（v3.1）

- **Composition ID**：`CommuteWars-Beijing`（已注册于 `video/src/Root.tsx`，与原有 `EP01`、`V2` 完全独立）
- **画幅 / 帧率 / 时长**：`1920 × 1080` @ `30 fps`，总计 `5138 帧`（`171.28s / 2:51`，含结尾 3 秒余音定格）
- **叙事形态**：纯音乐（《JOJO 黄金之风》处刑曲 `il vento d'oro` 剪辑版）+ 强音效卡点 + 极简战术大字/卡片（无配音）
- **合规红线（必须严守）**：
  1. **上屏文案禁用一切军事名词**（严禁：集团军、大军、两军、战线、战损、据点、会师、突围、闪电战、阵地战、强攻等）；保留片名《北京通勤大作战》与「处刑时刻」。
  2. **地图零敏感元素**：不画国界线、省界线（`BeijingStage` 中不要开启 `boundary`）；第三幕航线图只用纯雷达网格 + 两点光束。
  3. **口径与署名**：禁用“实测 / REAL-TIME / 标准地图”，统一称“模型推演”，结尾规范署名 `© OpenStreetMap contributors · BPR 分时拥堵模型推演`。
  4. **视角递进**：序幕、第一幕、第二幕全程宏观不出现“你”；第三幕才收束到个人（“你”）。

---

## 2. 已实算核验的核心数据（全部来自真实等时场，无需重算）

- **序幕（西单）**：03:00 1h 可达 `8,928 km²` → 18:00 仅剩 `446 km²`（`-95.0%`，即「只剩二十分之一」）。
- **第一幕（回天早八南下）**：
  - 官方人口口径（北京市《回天地区提升发展行动计划》）：`80 万–85 万人` → 卡片 `回天 · 80 万人 · 早八南下`。
  - 天通苑 08:00 面积 `3,479 km²`（vs 03:00 `6,850 km²`），**南北极度不对称**：**北 85.6% / 南 32.1%**。
  - 起终点一一对应：`回龙观 → 中关村`（03:00 `25.2m` → 08:00 **`54.9 min`**）；`天通苑 → 国贸`（03:00 `28.1m` → 08:00 **`>60 min`**）。
  - 战报卡：`北五环一线全面受阻。代价：全勤奖一份。`
- **第二幕（跨城约饭：中关村 × 通州北苑）**：
  - 03:00 共同 1h 可达区 **`6,522 km²`**，最快 **`15.8 min`** 在东直门附近相遇。
  - 18:00 共同 1h 可达区 **`685 km²`**（**`-89.5%`**），双方在中路受阻，**`T+34.8 min` 率先在奥森—望京一线（`116.4343, 40.0148`）首次碰头**。
  - 18:00 逐节点：`T+18m` 中关村到学院桥（`18.5m`）、通州到传媒大学/四惠桥前（`12.8–21.0m`）；`T+31m` 中关村到北辰桥（`31.0m`）、通州到朝阳公园（`30.0m`）。
  - 战报卡：`中路受阻，双方绕道北线碰头。` / `约饭，请定在望京。`
- **第三幕（处刑时刻：接机反转）**：
  - 航线：**大连周水子 (DLC) → 北京大兴 (PKX)**（成熟直飞快线，空中约 1 小时）。
  - 直线距离：中关村 → 大兴机场 **`53.4 km`**；南五环狼垡 → 大兴机场 **`31.5 km`**。
  - 18:00 中关村南下逐节点：`T+30m` 西四环五棵松（`29.5m`）→ `T+50m` 南四环丰台科技园（`49.5m`）→ `T+60m` **南五环狼垡（`59.25m`）**，距大兴机场仍有 `31.5 km`。
  - 微信对话：朋友 `我到了，你在哪？` / 你秒回 `快到了`；金句：`朋友落地了，你还在南五环。`
- **终幕**：
  - 3 组数字倒序砸屏：`国贸 -86.8%` → `金融街 -94.6%` → `西单 -95.0%`。
  - 两拍 JOJO 致敬台词：`我有一个梦想——` / `早八一小时，能到国贸。`
  - CTA：`你家通勤要多久？评论区报上起点和终点。`

---

## 3. 音频与节拍管线（已生成，可直接复用或重跑）

- **原曲**：`audio/《JOJO的奇妙冒险》黄金之风处刑曲「il vento d'oro」...mp3`（`296.04s`, 实测 `BPM = 135.439`, 1 拍 `0.4430s`）
- **剪辑与节拍提取脚本**：`video/scripts/prepare_cw_audio.py`
  - 剪辑结构：原曲 `00:00.00 – 01:39.90` + `0.48s` 静音呼吸（放第一声航班「叮咚！」）+ 原曲 `03:43.60 – 04:51.50`（3:45 处刑钢琴独奏 → 3:55 爆发 → 自然收尾）+ `3.0s` 结尾静音。
  - 输出音频：`audio/commute_wars_bgm.wav` & `video/public/commute_wars/bgm_cut.mp3`。
  - 输出节拍表：`video/src/commute_wars/beats.json`（含 370 拍精确时间戳/帧号、逐帧 `energy` 与 `bass` 曲线、5 幕精确起止帧）：
    - `prologue`: `0 .. 466` (`0.00s .. 15.53s`) — 466 帧为首拍 Drop
    - `act1_huitian`: `466 .. 1689` (`15.53s .. 56.30s`)
    - `act2_dinner`: `1689 .. 2997` (`56.30s .. 99.90s`)
    - `act3_airport`: `2997 .. 4068` (`99.90s .. 135.60s`) — `pianoInFrame=3011`, `boomFrame=3323`
    - `act4_finale`: `4068 .. 5138` (`135.60s .. 171.27s`)
- **合成音效包**：`video/scripts/prepare_cw_assets.py` → 输出至 `video/public/commute_wars/sfx/`
  - `chime.wav`（民航广播叮咚）、`impact_drop.wav`、`whoosh_cut.wav`、`radar_ping.wav`、`collision_spark.wav`、`wechat_pop.wav`、`alarm_pulse.wav`。

---

## 4. 当前代码结构与底层资产

### 代码目录：`video/src/commute_wars/`
- `beats.json` / `beats.ts`：节拍表与 `getBeatPulse` / `getDownbeatPulse` / `getBass` / `getImpactShake`。
- `CommuteWarsRoot.tsx`：主合成与全片 BGM / SFX 音轨编排。
- `ScenePrologue.tsx`、`SceneAct1Huitian.tsx`、`SceneAct2Dinner.tsx`、`SceneAct3Airport.tsx`、`SceneAct4Finale.tsx`：当前已接入 `BeijingStage` 的 5 幕实现（`npx tsc --noEmit` 0 报错）。
- `TacticalUI.tsx`：`CinemaHUD`、`CinemaCard`、`ImpactTitle`、`WechatCard`。
- `FrontlineCanvas.tsx`、`fieldLoader.ts`：早期自写 2D Canvas 原型（目前未被 `CommuteWarsRoot` 引用，可删除或参考其双层像素交集逻辑）。

### 可直接复用的核心底层资产
- **`video/src/ep01/BeijingStage.tsx`** & **`geo3d.ts`**：3×超采样双层点亮路网（`_base.png` + `_lit.png`）、2.5D 透视运镜（`cameraScale` / `cameraPitch` / `cameraYaw` / `cameraPan`）、环线/立汤路矢量高亮（`beijing_rings.json`）、`extraOrigins`、`highlightTimeBand`、`straightCompare`、`callouts`。
- **3×超采样底图**（`video/public/ep01/basemap/`，5760×3240）：已有 `xidan`, `tty`, `hlg`, `zgc`, `tongzhou`, `guomao`, `jrj`, `daxing`, `wangjing`, `xeqi`, `yizhuang` 共 11 套 `_base.png` + `_lit.png`。
- **完整 30 起点等时场**：`web/data/beijing/fields/*.bin`（gzip + temporal delta 8-bit，15s 精度）与 `web/data/beijing/manifest.json`（已同步一份到 `video/public/commute_wars/`）。

---

## 5. 当前视觉痛点 & 交接重点

用户对当前两版初稿的核心不满在于 **镜头语言不够炸裂、整体动效与构图缺乏电影/高燃剪辑感**：
1. **镜头与特写调度**：虽然第二版刚切回 `BeijingStage` 加入了基础推拉，但各幕特写构图（`cameraPan` 与目标地标对齐精度）、甩镜节奏、随鼓点急推/顿挫、以及镜头之间的转场设计仍很粗糙，需要逐幕在 Studio 里盯帧精修。
2. **「战线推进」视觉表现力**：目前仍偏柔和等时圈光晕，缺少更锐利的推进前沿质感、动态流光/箭头指引、以及第二幕 `中关村 × 通州` 碰撞时真正的 **熔金交集高亮**（`BeijingStage` 原生 `extraOrigins` 暂未单独着色交集区域，建议扩展）。
3. **音乐卡点与 UI 动效**：`beats.json` 已提供 370 拍精确帧号，但目前大部分转场和文字出场还没有严格对齐到具体小节/强拍上；UI 排版、雷达航线面板与微信卡片质感也可进一步提升。

---

## 6. 本地开发与渲染工作流

- **Python 环境**：`D:\TOOLS\miniconda3\envs\reach_engine\python.exe`（已装 `numpy`, `scipy`；未装 `librosa`）。
- **TypeScript 校验**：`Push-Location video; npx tsc --noEmit; Pop-Location`
- **Remotion Studio 实时预览**：`Push-Location video; npx remotion studio src/index.ts --port 3100 --no-open`（访问 `http://localhost:3100/CommuteWars-Beijing`）。
- **单帧快速视觉验收**：`Push-Location video; npx remotion still src/index.ts CommuteWars-Beijing out_frame.png --frame=120; Pop-Location`
- **正式渲染规范（避坑）**：
  - 将 `TEMP` / `TMP` 指向 `D:` 避免 C 盘空间不足；
  - 建议 `--muted --concurrency=4 --crf=20` 渲染视频轨，再单独用 Python + `ffmpeg` 混音合流；
  - **切勿改动**已归档的 `EP01`（`tag ep01-v1` / `video/out/EP01_Beijing_1080p30.mp4`）与已上线 B 站 Toy 的 `web/` 子仓库。
