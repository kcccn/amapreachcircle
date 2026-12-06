# v2 成片（51 城全屏巡礼版）制作说明

## 产物

| 文件 | 说明 |
|---|---|
| `video/out/final_v2.mp4` | 成片，1920×1080 / 30fps / H.264 + AAC，硬字幕烧录 |
| `script/subtitles_v2.srt` | 独立字幕（与硬字幕同一来源） |
| `audio/mix_v2.wav` | 旁白 + 原创 BGM（sidechain 闪避），−14 LUFS |
| `script/timing_v2.json` | 各章节、各句旁白的精确时间轴（帧） |
| `video/public/fields/` | 51 城 2 分钟一档 30 档到达时间场（PNG 编码 + meta） |
| `video/public/basemap/` | 51 城 16:9 底图（4 级路网 + 河流 + 湖泊 + 陆地） |

## 管线

```
ranking.json (337 城)
   └─ fetch_featured.py      51 城 × 8 批 × 30 档 Mapbox 等时圈 → data/cache/multi2/
   └─ build_time_fields.py   陆地裁剪 → 时间场 PNG/JSON（1024²，3 倍超采样底图对齐）
   └─ normalize_field_areas.py 各档面积按比例归一到主榜 60 分钟面积（30 档合并请求与单档差异 <1%）
   └─ extract_osm_local.py   china-latest.osm.pbf → data/cache/osm/{adcode}.json
   └─ build_basemap.py       4 级路网 + 命名河流 + NE 10m 湖泊/陆地 → 16:9 底图
                             （5 座锁定同比例尺的城市另生成更宽的画布，保证 zoom<1 时铺满屏幕）
script/build_script_v2.py    edge-tts 分句配音 + timing_v2.json（占位符从 ranking.json 注入）
script/build_audio_v2.py     拼合旁白、生成 SRT、原创 BGM、sidechain 混音 −14 LUFS
video/src/scenes/V2*.tsx     8 个章节镜头，时长全部来自 timing_v2.json
video/scripts/render-all-v2.sh + assemble_v2.py  渲染 → 拼接 → 烧字幕 → 混音
```

一键：`make data-v2 && make audio-v2 && make video-v2`

## 章节与镜头 ID

| Composition | 内容 | 帧数 |
|---|---|---|
| `V2-A-Hook` | 成都引入 → 北上汉郑同比例尺快切 → 第 1 名悬念（隐藏城名 + 上海虚线） | 1061 |
| `V2-B-Caliber` | 成都背景 + 三条口径标签 | 812 |
| `V2-C1-Plains` | 01 平原与盆地（14 城，`emerald`） | 2422 |
| `V2-C2-Rivers` | 02 江河与海岸（16 城，`cyan`） | 2704 |
| `V2-C3-Valleys` | 03 山谷与高原（11 城，`crimson`） | 1859 |
| `V2-D-TopTen` | 04 全国前十倒序（10 → 1，`gold`） | 3062 |
| `V2-E-Coda` | 8 城剪影叠化 + 地理指纹收束 | 1148 |
| `V2-F-Method` | 方法与局限卡片 + 互动提问 | 438 |

合计 13,506 帧 = 450.2 s（7.5 分钟）。

## 成片验收（2026-12-03 03:24）

- `video/out/final_v2.mp4`：1920×1080 / 30fps / H.264 + AAC，450.2 s（13,506 帧），−14.1 LUFS。
- 硬字幕位置 y = h − 155，与底部进度条、面积数字、比例尺互不重叠；过长句子按不切断英文单词的规则拆行。
- 章节内城市时间窗按旁白里城名出现的位置分配（`mentionSlots`），保证「字幕在说哪座城、画面就是哪座城」。
- 5 座锁定同比例尺的城市（江门 / 北京 / 上海 / 武汉 / 郑州）底图单独加宽，zoom < 1 时仍铺满全屏。
- 关键帧自查：`video/out/stills_v2/`；成片抽帧：`video/out/check_v2/`。

## 口径

与 `CLAUDE.md` 第 9 节一致：337 城（含 4 直辖市，不含港澳台），起点为高德/DataV 行政区中心点，
Mapbox `driving` 60 分钟等时圈，裁剪到 DataV 省界 ∩ NE 10m 海岸线生成的陆地，
Albers 等积投影算面积，不含实时路况。所有画面数字来自 `data/out/ranking.json`。
