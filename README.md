# City Reach Circle — 城市可达性等时圈项目

本项目分为 **网页交互（Web）** 与 **数据可视化视频（Video）** 两大产出线，共享底层的 **OSM + 路网/轨交计算引擎（Data）**。

## 目录结构

### 1. 网页 Part（`web/`，独立 Git 仓库 → GitHub Pages / B 站 Toy）
- `web/index.html`：已上线版本《北京 · 一小时能开多远》（WebGL + 高德暗色底图 + 24h 分时驾车等时圈）
- `web/data/beijing/`：驾车等时场（`.f8z`）与 `manifest.json`
- `web/data/beijing_metro/`：北京地铁 + 10 min 真实步行覆盖数据（`metro_graph.json` + `walk_grid.bin`）
- `web/DEEPSEEK_METRO_SPEC.md`：地铁等时图 + 10 min 步行覆盖前端开发规格书

### 2. 视频 Part（`video/` + `script/` + `audio/`）
- `video/`：Remotion 视频工程（EP01 北京驾车等时圈、Commute Wars 动画组件与渲染脚本）
- `script/`：分镜文案、配音与字幕脚本
- `audio/`：本地配音与 BGM 资产（gitignored）
- `docs/`：分镜说明、交付记录与历史归档（`legacy_index.html`）

### 3. 共享数据引擎（`data/`）
- `data/src/commute_engine.py`：驾车分时 BPR 路网引擎
- `data/src/metro_engine.py`：北京地铁多模态图 + 10 min 真实步行覆盖引擎
- `data/src/collect_corridors.py` & `corridor_config.py`：16 城 111 对走廊实测验证采集器
- `data/src/eval_metrics_v2.py` / `eval_shanghai_zeroshot.py` / `tune_shanghai_ablation.py`：模型校验与消融脚本
- `data/src/pack_fields_f8z.py`：等时场 `.f8z` 打包工具
- `data/raw/` & `data/cache/`：本地 OSM PBF、路网缓存与实测缓存（均 gitignored，不入库）
