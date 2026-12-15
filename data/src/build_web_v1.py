"""离线批量生成网页版 v1 静态数据包（北京 30 热门地标 × 24 整点 = 720 帧）。

特点：
1. 复用 commute_engine v4（BPR b=4 + OSM KDE + 原生 C -O3 多线程内核）。
2. 直接在 Web Mercator (EPSG:3857) 网格上用 scipy.ndimage.distance_transform_edt 极速栅格化（~15 ms/帧），
   与 MapLibre / 天地图 / 高德 WebGL 纹理 100% 线性对齐、零投影畸变。
3. 到达秒数（0..3600s, 65535=不可达）无损打包到普通 8-bit PNG 的 R/G 通道（R=hi, G=lo），
   浏览器原生 Image 加载零依赖、单帧仅 ~12-20 KB，WebGL 片元着色器 60fps 实时拖滑块。

用法：
  D:\\TOOLS\\miniconda3\\envs\\reach_engine\\python.exe -X utf8 data/src/build_web_v1.py
"""
import json
import math
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt
from scipy.spatial import cKDTree

import commute_engine as ce
from config import ROOT

WEB_DIR = ROOT / "web"
DATA_DIR = WEB_DIR / "data" / "beijing"
FIELDS_DIR = DATA_DIR / "fields"

GRID_SIZE = 384          # 384x384 Web Mercator 网格（~450m/px，WebGL 双线性/平滑渲染极其细腻且单帧仅 ~15KB）
PAD = 0.05
R_BUFFER_M = 600.0
V_ACCESS_MPS = 18.0 / 3.6
MAX_SEC = 3600.0
UNREACHABLE = 65535

# 30 个北京高频通勤/商圈/睡城/枢纽地标（WGS-84）
PRESET_ORIGINS = [
    # 科技与高校
    {"id": "zgc",    "name": "中关村",     "group": "科技园区", "wgs": [116.3105, 39.9834]},
    {"id": "xeqi",   "name": "西二旗",     "group": "科技园区", "wgs": [116.3060, 40.0530]},
    {"id": "wangjing","name": "望京",      "group": "科技园区", "wgs": [116.4700, 39.9985]},
    {"id": "wdk",    "name": "五道口",     "group": "科技园区", "wgs": [116.3377, 39.9929]},
    {"id": "shangdi","name": "上地",       "group": "科技园区", "wgs": [116.3118, 40.0326]},
    {"id": "jxxq",   "name": "酒仙桥",     "group": "科技园区", "wgs": [116.4945, 39.9752]},
    {"id": "ftkjy",  "name": "丰台科技园", "group": "科技园区", "wgs": [116.2975, 39.8256]},
    {"id": "yizhuang","name": "亦庄桥",    "group": "科技园区", "wgs": [116.4803, 39.8031]},
    # 核心商圈
    {"id": "guomao", "name": "国贸 CBD",   "group": "核心商圈", "wgs": [116.4560, 39.9085]},
    {"id": "xidan",  "name": "西单",       "group": "核心商圈", "wgs": [116.3680, 39.9073]},
    {"id": "jrj",    "name": "金融街",     "group": "核心商圈", "wgs": [116.3568, 39.9145]},
    {"id": "slt",    "name": "三里屯",     "group": "核心商圈", "wgs": [116.4543, 39.9336]},
    {"id": "lize",   "name": "丽泽商务区", "group": "核心商圈", "wgs": [116.3282, 39.8655]},
    {"id": "oly",    "name": "奥林匹克公园","group": "核心商圈", "wgs": [116.3910, 40.0020]},
    {"id": "wfj",    "name": "王府井",     "group": "核心商圈", "wgs": [116.4112, 39.9135]},
    # 大型通勤睡城 & 卫星城
    {"id": "hlg",    "name": "回龙观",     "group": "通勤居住", "wgs": [116.3360, 40.0708]},
    {"id": "tty",    "name": "天通苑",     "group": "通勤居住", "wgs": [116.4066, 40.0752]},
    {"id": "tongzhou","name": "通州北苑",  "group": "通勤居住", "wgs": [116.6370, 39.9040]},
    {"id": "changping","name": "昌平城区", "group": "通勤居住", "wgs": [116.2310, 40.2207]},
    {"id": "shunyi", "name": "顺义城区",   "group": "通勤居住", "wgs": [116.6545, 40.1300]},
    {"id": "daxing", "name": "大兴黄村",   "group": "通勤居住", "wgs": [116.3328, 39.7285]},
    {"id": "liangxiang","name": "房山良乡","group": "通勤居住", "wgs": [116.1430, 39.7350]},
    {"id": "shahe",  "name": "沙河",       "group": "通勤居住", "wgs": [116.2886, 40.1485]},
    {"id": "gucheng","name": "石景山古城", "group": "通勤居住", "wgs": [116.1904, 39.9074]},
    # 交通枢纽
    {"id": "t3",     "name": "首都机场 T3","group": "交通枢纽", "wgs": [116.6140, 40.0550]},
    {"id": "pkx",    "name": "大兴机场",   "group": "交通枢纽", "wgs": [116.4105, 39.5098]},
    {"id": "bjs",    "name": "北京南站",   "group": "交通枢纽", "wgs": [116.3790, 39.8651]},
    {"id": "bjw",    "name": "北京西站",   "group": "交通枢纽", "wgs": [116.3220, 39.8949]},
    {"id": "bjz",    "name": "北京站",     "group": "交通枢纽", "wgs": [116.4272, 39.9028]},
    {"id": "bjcy",   "name": "北京朝阳站", "group": "交通枢纽", "wgs": [116.5078, 39.9462]},
]


def wgs_to_merc(lon, lat):
    """WGS-84 -> Web Mercator (EPSG:3857) 米。"""
    R = 6378137.0
    x = np.radians(lon) * R
    y = np.log(np.tan(np.pi / 4.0 + np.radians(lat) / 2.0)) * R
    return x, y


def merc_to_wgs(x, y):
    R = 6378137.0
    lon = np.degrees(x / R)
    lat = np.degrees(2.0 * np.arctan(np.exp(y / R)) - np.pi / 2.0)
    return lon, lat


def rasterize_merc_rg(mx, my, dist, u_all, indices, bbox_merc, cos_lat, size=GRID_SIZE):
    """极速 Web Mercator 栅格化（EDT ~15ms/帧），打包成 8-bit RGB PNG（R=hi, G=lo 存秒数）。"""
    xmin, ymin, xmax, ymax = bbox_merc
    step_merc = (xmax - xmin) / size
    step_real_m = step_merc * cos_lat  # 真实地面米/像素

    reachable = np.isfinite(dist) & (dist <= MAX_SEC)
    grid = np.full((size, size), np.inf, dtype=np.float32)

    def splat(px_x, px_y, t_val):
        ix = ((px_x - xmin) / step_merc).astype(np.int32)
        iy = ((ymax - px_y) / step_merc).astype(np.int32)
        ok = (ix >= 0) & (ix < size) & (iy >= 0) & (iy < size)
        np.minimum.at(grid, (iy[ok], ix[ok]), t_val[ok])

    # 1. 所有可达节点
    splat(mx[reachable], my[reachable], dist[reachable].astype(np.float32))

    # 2. 长边中点插值（防止高速长边跨像素断链）
    both = reachable[u_all] & reachable[indices]
    eu, ev = u_all[both], indices[both]
    dx = mx[ev] - mx[eu]
    dy = my[ev] - my[eu]
    elen = np.hypot(dx, dy)
    long_m = elen > step_merc * 0.9
    if np.any(long_m):
        eu_l, ev_l = eu[long_m], ev[long_m]
        el_l = elen[long_m]
        for k in (1, 2, 3):
            m = el_l > step_merc * (k * 0.9)
            if not np.any(m):
                break
            frac = (k * 0.5) / np.maximum(1.0, np.ceil(el_l[m] / (step_merc * 0.9)))
            splat(
                mx[eu_l[m]] + frac * (mx[ev_l[m]] - mx[eu_l[m]]),
                my[eu_l[m]] + frac * (my[ev_l[m]] - my[eu_l[m]]),
                (dist[eu_l[m]] + frac * (dist[ev_l[m]] - dist[eu_l[m]])).astype(np.float32),
            )

    # 3. 欧氏距离变换做接驳缓冲（R_BUFFER_M 内按 18 km/h 接驳）
    empty = np.isinf(grid)
    if np.all(empty):
        rgb = np.zeros((size, size, 3), dtype=np.uint8)
        rgb[:, :, 0] = 255
        rgb[:, :, 1] = 255
        return rgb, [0.0] * 6

    d_px, (ny, nx) = distance_transform_edt(empty, return_indices=True)
    d_real_m = d_px * step_real_m
    t_grid = grid[ny, nx] + (d_real_m / V_ACCESS_MPS)
    t_grid[d_real_m > R_BUFFER_M] = np.inf

    # 统计 10..60 分钟面积（km²）
    px_area_km2 = (step_real_m * step_real_m) / 1e6
    rings = [round(float(np.sum(t_grid <= m * 60.0)) * px_area_km2, 1) for m in (10, 20, 30, 40, 50, 60)]

    # 打包秒数（0..3600 -> uint16，65535=不可达）到 RGB 的 R/G 通道
    u16 = np.full((size, size), UNREACHABLE, dtype=np.uint16)
    ok = t_grid <= MAX_SEC
    u16[ok] = np.clip(np.round(t_grid[ok]), 0, 3600).astype(np.uint16)

    rgb = np.zeros((size, size, 3), dtype=np.uint8)
    rgb[:, :, 0] = (u16 >> 8).astype(np.uint8)
    rgb[:, :, 1] = (u16 & 0xFF).astype(np.uint8)
    return rgb, rings


def main():
    t0 = time.perf_counter()
    cfg = ce.CITIES["beijing"]
    npz_p = ce.GRAPH_DIR / "beijing.npz"
    g = np.load(npz_p)
    coords = g["coords"]
    indptr = np.ascontiguousarray(g["indptr"], dtype=np.int32)
    indices = np.ascontiguousarray(g["indices"], dtype=np.int32)
    cls = g["cls"]
    t_free, edge_len, u_all = ce.upgrade_legacy_npz_in_memory(g, cfg["bbox_center_wgs"])
    t_free = np.ascontiguousarray(t_free, dtype=np.float32)

    rho_eff, tidal_eff, node_rho, xy_km, (mlon, mlat, cos_lat) = ce.build_bpr_fields(
        coords, indptr, indices, cls, edge_len, u_all
    )
    d_curve = cfg["diurnal_delay"]
    q_curve = np.power(np.maximum(0.0, d_curve - 1.0) / (float(d_curve.max()) - 1.0), 0.25)
    a_calib = ce.calibrate_a(indptr, indices, t_free, rho_eff, tidal_eff, node_rho, q_curve, cfg["target_1800_delay"])

    # 预投影全部节点到 Web Mercator
    mx, my = wgs_to_merc(coords[:, 0].astype(np.float64), coords[:, 1].astype(np.float64))
    tree = cKDTree(xy_km)

    FIELDS_DIR.mkdir(parents=True, exist_ok=True)
    hours = list(range(24))

    # 提前吸附全部地标节点
    lm_nodes = {}
    for o in PRESET_ORIGINS:
        ox = (o["wgs"][0] - mlon) * 111.32 * cos_lat
        oy = (o["wgs"][1] - mlat) * 110.54
        _, idx = tree.query([ox, oy])
        lm_nodes[o["id"]] = int(idx)

    manifest_origins = []
    total_bytes = 0

    for i, orig in enumerate(PRESET_ORIGINS):
        oid = orig["id"]
        start_idx = lm_nodes[oid]
        ts = time.perf_counter()

        # 8 线程并行算该地标全天 24 个整点
        with ThreadPoolExecutor(max_workers=8) as ex:
            dists = list(ex.map(
                lambda h: ce.dijkstra_bpr(indptr, indices, t_free, rho_eff, tidal_eff, start_idx, h * 3600.0, q_curve, a_calib, max_sec=MAX_SEC),
                hours,
            ))

        # 用 03:00 自由流包络确定该地标全天统一 Web Mercator 正方形 bbox
        d03 = dists[3]
        rf = np.isfinite(d03) & (d03 <= MAX_SEC)
        ox_m, oy_m = wgs_to_merc(orig["wgs"][0], orig["wgs"][1])
        half_m = float(max(np.max(np.abs(mx[rf] - ox_m)), np.max(np.abs(my[rf] - oy_m))) + R_BUFFER_M / cos_lat) * (1.0 + PAD)
        bbox_merc = (ox_m - half_m, oy_m - half_m, ox_m + half_m, oy_m + half_m)
        min_lon, min_lat = merc_to_wgs(bbox_merc[0], bbox_merc[1])
        max_lon, max_lat = merc_to_wgs(bbox_merc[2], bbox_merc[3])
        c_lat = math.cos(math.radians(orig["wgs"][1]))

        areas_24 = []
        # 记录该起点到其他 29 个预设地标在 24 整点的到达分钟数（供前端悬浮/地标卡片秒显）
        lm_times_24 = {}

        for h, d_arr in zip(hours, dists):
            rgb, rings = rasterize_merc_rg(mx, my, d_arr, u_all, indices, bbox_merc, c_lat, GRID_SIZE)
            out_png = FIELDS_DIR / f"{oid}_{h:02d}.png"
            Image.fromarray(rgb, mode="RGB").save(out_png, optimize=True)
            total_bytes += out_png.stat().st_size
            areas_24.append(rings)

        # 精简存每个关键时刻（24h）到其他地标的耗时（分钟，保留1位，>60存 null）
        for other in PRESET_ORIGINS:
            if other["id"] == oid:
                continue
            oidx = lm_nodes[other["id"]]
            arr = []
            for d_arr in dists:
                v = d_arr[oidx]
                arr.append(round(float(v) / 60.0, 1) if (np.isfinite(v) and v <= MAX_SEC) else None)
            lm_times_24[other["id"]] = arr

        a03 = areas_24[3][-1]
        a18 = areas_24[18][-1]
        shrink = round((1.0 - a18 / a03) * 100.0, 1) if a03 > 0 else 0.0
        manifest_origins.append({
            "id": oid,
            "name": orig["name"],
            "group": orig["group"],
            "wgs": orig["wgs"],
            "bbox_wgs": [round(float(min_lon), 5), round(float(min_lat), 5), round(float(max_lon), 5), round(float(max_lat), 5)],
            "areas_24": areas_24,  # 24 x 6 (10,20,30,40,50,60 min km²)
            "to_landmarks": lm_times_24,
            "area_0300_60m": a03,
            "area_1800_60m": a18,
            "shrink_pct_1800": shrink,
        })
        print(f"  [{i+1:2d}/{len(PRESET_ORIGINS)}] {orig['name']:6s} ({oid:10s}) | 03:00={areas_24[3][-1]:6.0f} km² -> 18:00={areas_24[18][-1]:5.0f} km² ({time.perf_counter()-ts:.2f}s)", flush=True)

    existing_basemap_bbox = [115.23234, 38.81623, 117.63332, 40.90796]
    existing_manifest_p = DATA_DIR / "manifest.json"
    if existing_manifest_p.exists():
        try:
            old_m = json.loads(existing_manifest_p.read_text(encoding="utf-8"))
            if isinstance(old_m.get("basemap_bbox"), list) and len(old_m["basemap_bbox"]) == 4:
                existing_basemap_bbox = old_m["basemap_bbox"]
        except Exception:
            pass

    manifest = {
        "city": "beijing",
        "city_id": "bj",
        "city_name": "北京",
        "model_version": "BPR-v5",
        "bpr_a": round(float(a_calib), 3),
        "validation_mape": 14.6,
        "default_origin": "zgc",
        "center": [116.3974, 39.9087],
        "zoom": 9.2,
        "basemap_bbox": existing_basemap_bbox,
        "grid_size": GRID_SIZE,
        "hours": hours,
        "diurnal_delay": [round(float(np.interp(h, ce.DIURNAL_HOURS, d_curve)), 2) for h in hours],
        "engine": "BPR-v5 (b=4, L=4km, tanh^0.9, alpha=0.24/pm0.25)",
        "citation": cfg["report_citation"],
        "origins": manifest_origins,
    }
    (DATA_DIR / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8")
    print(f"\n完成！共生成 {len(PRESET_ORIGINS) * 24} 帧，总大小 {total_bytes / 1e6:.2f} MB，总耗时 {time.perf_counter()-t0:.1f}s -> {DATA_DIR}", flush=True)


if __name__ == "__main__":
    main()
