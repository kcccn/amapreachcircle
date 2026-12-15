"""真实通勤 BPR 引擎 v5（跨城通用自由流补灯 + 核心饱和密度场 + 均值守恒不对称潮汐 + 原生 C -O3 内核）。

核心特性：
1. 底层自由流：OSM 路网巡航车速 × 通用巡航系数 (1.14) + 自动平面交叉口/80m 去重红绿灯 14s 期望延误。
2. BPR 路阻函数（b = 4）：edge_mult = 1 + a * (tanh(rho/p95)^0.90 * beta(cls) * q_adj(t) * (1 + alpha * tidal(t) * grad_out))^4
   - rho(x)：OSM 主干道长度核密度（L = 4.0 km），经 tanh 饱和压缩抑制核心区 4 次方过冲并保持多中心特征；
   - grad_out：平滑密度场负梯度方向（-∇ρ），自动识别早进城 (-1.0) / 晚出城 (+0.25) 不对称潮汐（覆盖全干道并作 Jensen 均值守恒校正）；
   - beta(cls)：3 组道路等级权重（高速/快速、信号干道、支路）；
   - a：由核心建成区（rho > 0.92）随机 OD 阻尼迭代自动校准至高峰延时指标，零手工微调。
3. 原生 C -O3 内核（td_dijkstra.dll）+ ctypes 释放 GIL 多线程并行。

用法（在 reach_engine conda 环境下）：
  python -X utf8 data/src/commute_engine.py --city beijing --build-graph
  python -X utf8 data/src/commute_engine.py --city beijing --run --depart 03:00 08:00 12:00 18:00 21:00
  python -X utf8 data/src/commute_engine.py --city beijing --run --origins bj_zgc --depart 03:00 18:00 --no-export
"""
import argparse
import ctypes
import heapq
import json
import math
import re
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import osmium
from PIL import Image, ImageDraw
from pyproj import Transformer
from scipy.ndimage import gaussian_filter
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra as sp_dijkstra
from scipy.spatial import cKDTree
from shapely.geometry import shape
from shapely.ops import transform, unary_union

from config import CACHE, RAW, ROOT

PBF = RAW / "osm" / "china-latest.osm.pbf"
GRAPH_DIR = CACHE / "graphs"
OUT_FIELDS = ROOT / "video" / "public" / "fields"
DLL_PATH = Path(__file__).resolve().parent / "td_dijkstra.dll"

SIZE = 1024
PAD = 0.06
UNREACHABLE = 65535
R_BUFFER_M = 600.0
V_ACCESS_MPS = 18.0 / 3.6
SAMPLE_STEP_M = 200.0
MAX_SEC = 3600.0

# ---- 底层物理路网常量（全国通用，不随城市调整）----
CLASS_LIST = [
    "motorway", "motorway_link", "trunk", "trunk_link",
    "primary", "primary_link", "secondary", "secondary_link",
    "tertiary", "tertiary_link", "unclassified", "residential", "living_street",
]
CLASS_ID = {k: i for i, k in enumerate(CLASS_LIST)}
DEFAULT_SPEED = {
    "motorway": 100.0, "motorway_link": 50.0,
    "trunk": 75.0, "trunk_link": 42.0,
    "primary": 55.0, "primary_link": 35.0,
    "secondary": 42.0, "secondary_link": 30.0,
    "tertiary": 32.0, "tertiary_link": 25.0,
    "unclassified": 26.0, "residential": 20.0, "living_street": 16.0,
}
MAXSPEED_DISCOUNT = {
    "motorway": 0.92, "motorway_link": 0.88,
    "trunk": 0.90, "trunk_link": 0.85,
    "primary": 0.88, "primary_link": 0.82,
    "secondary": 0.85, "secondary_link": 0.80,
    "tertiary": 0.80, "tertiary_link": 0.78,
    "unclassified": 0.78, "residential": 0.75, "living_street": 0.70,
}
SIGNAL_DELAY_SEC = 14.0
SIGNAL_DEDUP_M = 80.0
FREEFLOW_PACE_FACTOR = 1.14  # 通用巡航车速系数（对齐夜间 03:00 高速与地面干道实测节奏）
EXCLUDE_ACCESS = {"no", "private", "military", "agricultural", "forestry"}

# ---- BPR 跨城市通用物理模型 v5 ----
BPR_L_KM = 4.0              # 空间密度场 KDE 带宽（km）
BPR_GAMMA = 0.90            # 核心饱和 tanh(rho)^gamma 指数
BPR_ALPHA = 0.24            # 潮汐方向强度（进入 BPR 4 次方内，并作 Jensen 均值守恒）
BPR_PM_TIDAL_SCALE = 0.25   # 晚高峰净方向潮汐弱于早高峰（1.0 vs 0.25）
CALIB_RHO_THRESHOLD = 0.92  # 核心建成区阈值（对齐报告高峰延时指数）
# 3 组道路等级比值：封闭高速/快速(1.05)、信号干道(1.00/0.96)、支路(0.90/0.85)
BPR_BETA = np.array([
    1.05, 1.05, 1.05, 1.05,  # motorway, trunk
    1.00, 1.00, 0.96, 0.96,  # primary, secondary
    0.90, 0.90, 0.88, 0.85, 0.85,  # tertiary & local
], dtype=np.float32)

# ---- 24 小时典型工作日分时延时曲线（累计多日实测曲线插值）----
DIURNAL_HOURS = np.array([
    0.0, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 8.5, 9.0, 10.0, 11.0,
    12.0, 13.0, 14.0, 15.0, 16.0, 17.0, 17.5, 18.0, 18.5, 19.0, 20.0, 21.0, 22.0, 23.0, 24.0,
], dtype=np.float64)
DIURNAL_DELAY_BEIJING = np.interp(
    DIURNAL_HOURS,
    [0, 3, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10.5, 12, 14, 16, 17, 17.5, 18, 19, 21, 22.5, 24],
    [1.00, 1.00, 1.05, 1.29, 1.79, 2.11, 2.01, 1.93, 1.97, 1.79, 1.45, 1.29, 1.38, 1.54, 2.40, 2.46, 2.26, 1.65, 1.20, 1.11, 1.00],
)
DIURNAL_DELAY_SHANGHAI = np.interp(
    DIURNAL_HOURS,
    [0, 3, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10.5, 12, 14, 16, 17, 17.5, 18, 18.5, 19, 19.5, 21, 22.5, 24],
    [1.00, 1.00, 1.03, 1.16, 1.52, 1.69, 1.72, 1.58, 1.41, 1.36, 1.28, 1.22, 1.35, 1.35, 1.88, 1.85, 1.73, 1.50, 1.40, 1.24, 1.11, 1.06, 1.00],
)

CITIES = {
    "beijing": {
        "adcode": "110100",
        "name": "北京市",
        "bbox_center_wgs": (116.3974, 39.9087),  # 仅用于裁剪 PBF 框，不参与拥堵计算
        "radius_deg": 1.15,
        "diurnal_delay": DIURNAL_DELAY_BEIJING,
        "target_1800_delay": 2.26,
        "report_citation": "多日 11 对正交走廊全天高德实测分时曲线 + BPR-v5 跨城物理校准",
        "origins": {
            "bj_zgc": {"name": "中关村", "wgs": (116.3105, 39.9834)},
            "bj_gm":  {"name": "国贸CBD", "wgs": (116.4560, 39.9085)},
        },
        "landmarks": [
            ("西二旗",     116.3060, 40.0530),
            ("回龙观",     116.3360, 40.0708),
            ("天通苑",     116.4066, 40.0752),
            ("望京",       116.4700, 39.9985),
            ("西单",       116.3680, 39.9073),
            ("国贸",       116.4560, 39.9085),
            ("通州北苑",   116.6370, 39.9040),
            ("亦庄桥",     116.4803, 39.8031),
            ("首都机场T3", 116.6140, 40.0550),
            ("大兴机场",   116.4105, 39.5098),
            ("燕郊",       116.8050, 39.9560),
            ("昌平城区",   116.2310, 40.2207),
            ("房山良乡",   116.1430, 39.7350),
        ],
    },
    "shanghai": {
        "adcode": "310100",
        "name": "上海市",
        "bbox_center_wgs": (121.4737, 31.2304),
        "radius_deg": 0.90,
        "diurnal_delay": DIURNAL_DELAY_SHANGHAI,
        "target_1800_delay": 1.73,
        "report_citation": "多日 12 对正交走廊全天高德实测分时曲线 + BPR-v5 跨城物理校准",
        "origins": {
            "sh_ljz":  {"name": "陆家嘴", "wgs": (121.5017, 31.2382)},
            "sh_rmgc": {"name": "人民广场", "wgs": (121.4737, 31.2304)},
        },
        "landmarks": [
            ("陆家嘴",     121.5017, 31.2382),
            ("人民广场",   121.4737, 31.2304),
            ("徐家汇",     121.4368, 31.1956),
            ("张江科学城", 121.5877, 31.2019),
            ("五角场",     121.5146, 31.3001),
            ("虹桥枢纽",   121.3202, 31.1941),
            ("浦东机场",   121.8057, 31.1497),
            ("莘庄",       121.3853, 31.1112),
            ("嘉定新城",   121.2545, 31.3296),
            ("松江新城",   121.2306, 31.0308),
            ("青浦新城",   121.1242, 31.1506),
            ("大宁国际",   121.4518, 31.2804),
        ],
    },
}


def _load_c_lib():
    if not DLL_PATH.exists():
        return None
    lib = ctypes.CDLL(str(DLL_PATH))
    lib.td_dijkstra_bpr.argtypes = [
        ctypes.c_int32,
        ctypes.POINTER(ctypes.c_int32), ctypes.POINTER(ctypes.c_int32),
        ctypes.POINTER(ctypes.c_float), ctypes.POINTER(ctypes.c_float), ctypes.POINTER(ctypes.c_float),
        ctypes.c_int32, ctypes.c_double, ctypes.c_double,
        ctypes.POINTER(ctypes.c_double), ctypes.POINTER(ctypes.c_double), ctypes.c_int32,
        ctypes.POINTER(ctypes.c_double),
    ]
    return lib


_C_LIB = _load_c_lib()


def parse_hhmm(s):
    h, m = map(int, s.strip().split(":"))
    return h * 3600.0 + m * 60.0


def fmt_hhmm(sec):
    sec = sec % 86400.0
    h = int(sec // 3600)
    m = int((sec % 3600) // 60)
    return f"{h:02d}{m:02d}"


def tidal_sign(clock_sec):
    """早高峰强进城 (-1.0)，晚高峰弱出城 (+BPR_PM_TIDAL_SCALE)，平峰/夜间 (0.0)。"""
    h = (clock_sec % 86400.0) / 3600.0
    if 6.5 <= h <= 11.0:
        return -float(np.interp(h, [6.5, 7.5, 9.5, 11.0], [0.0, 1.0, 1.0, 0.0]))
    if 15.5 <= h <= 20.5:
        return BPR_PM_TIDAL_SCALE * float(np.interp(h, [15.5, 16.75, 19.0, 20.5], [0.0, 1.0, 1.0, 0.0]))
    return 0.0


def parse_maxspeed(val, cls_name):
    if val:
        m = re.search(r"(\d+(?:\.\d+)?)", str(val))
        if m:
            spd = float(m.group(1))
            if "mph" in str(val).lower():
                spd *= 1.60934
            if 10.0 <= spd <= 140.0:
                return spd
    return DEFAULT_SPEED[cls_name]


def build_city_graph(city_key):
    """从本地 china-latest.osm.pbf 提取城市驾车路网 + 80m 去重红绿灯，保存为 data/cache/graphs/{city}.npz。"""
    cfg = CITIES[city_key]
    clon, clat = cfg["bbox_center_wgs"]
    r_deg = cfg["radius_deg"]
    cos_lat = math.cos(math.radians(clat))
    min_lon, max_lon = clon - r_deg / cos_lat, clon + r_deg / cos_lat
    min_lat, max_lat = clat - r_deg, clat + r_deg

    t0 = time.perf_counter()
    print(f"[{city_key}] 扫描 PBF 提取路网与红绿灯...", flush=True)

    import gc

    sig_ids = set()
    ways = []
    node_coords = {}

    gc.disable()
    try:
        fp = (
            osmium.FileProcessor(str(PBF))
            .with_locations("flex_mem")
            .with_filter(osmium.filter.KeyFilter("highway"))
        )
        for o in fp:
            if o.is_node():
                if o.tags.get("highway") == "traffic_signals" and o.location.valid():
                    lo, la = o.location.lon, o.location.lat
                    if min_lon <= lo <= max_lon and min_lat <= la <= max_lat:
                        sig_ids.add(o.id)
            elif o.is_way():
                hw = o.tags.get("highway")
                if hw not in CLASS_ID:
                    continue
                if o.tags.get("access") in EXCLUDE_ACCESS or o.tags.get("motor_vehicle") in EXCLUDE_ACCESS:
                    continue
                nds = o.nodes
                if len(nds) < 2:
                    continue
                # 快速首尾/任一节点 bbox 过滤（C++ flex_mem 已填好坐标）
                in_box = False
                raw_nids = []
                pts = []
                for nd in nds:
                    if not nd.location.valid():
                        continue
                    lo, la = nd.location.lon, nd.location.lat
                    raw_nids.append(nd.ref)
                    pts.append((lo, la))
                    if min_lon <= lo <= max_lon and min_lat <= la <= max_lat:
                        in_box = True
                if not in_box or len(raw_nids) < 2:
                    continue
                for nid, (lo, la) in zip(raw_nids, pts):
                    if min_lon <= lo <= max_lon and min_lat <= la <= max_lat:
                        node_coords[nid] = (lo, la)
                spd = parse_maxspeed(o.tags.get("maxspeed"), hw) * MAXSPEED_DISCOUNT[hw]
                ow = o.tags.get("oneway", "")
                is_ow = (ow in ("yes", "true", "1")) or (hw in ("motorway", "motorway_link") and ow != "no")
                rev_ow = ow == "-1"
                ways.append((raw_nids, CLASS_ID[hw], spd, is_ow, rev_ow))
    finally:
        gc.enable()

    # 80m 空间去重红绿灯
    sig_list = [nid for nid in sig_ids if nid in node_coords]
    dedup_sig = set()
    if sig_list:
        s_xy = np.array([((node_coords[nid][0] - clon) * 111320.0 * cos_lat,
                          (node_coords[nid][1] - clat) * 110540.0) for nid in sig_list], dtype=np.float64)
        stree = cKDTree(s_xy)
        visited = np.zeros(len(sig_list), dtype=bool)
        for i in range(len(sig_list)):
            if visited[i]:
                continue
            dedup_sig.add(sig_list[i])
            for j in stree.query_ball_point(s_xy[i], SIGNAL_DEDUP_M):
                visited[j] = True

    nid_to_idx = {nid: i for i, nid in enumerate(node_coords.keys())}
    coords = np.array([node_coords[nid] for nid in node_coords.keys()], dtype=np.float32)

    u_list, v_list, t_drive_l, has_sig_l, cls_l = [], [], [], [], []
    for nids, cid, spd_kmh, is_ow, rev_ow in ways:
        mps = spd_kmh / 3.6
        for a, b in zip(nids[:-1], nids[1:]):
            if a not in nid_to_idx or b not in nid_to_idx:
                continue
            ua, ub = nid_to_idx[a], nid_to_idx[b]
            d_m = math.hypot((coords[ub, 0] - coords[ua, 0]) * 111320.0 * cos_lat,
                             (coords[ub, 1] - coords[ua, 1]) * 110540.0)
            td = max(0.2, d_m / mps)
            if not rev_ow:
                u_list.append(ua); v_list.append(ub); t_drive_l.append(td)
                has_sig_l.append(1 if b in dedup_sig else 0); cls_l.append(cid)
            if not is_ow:
                u_list.append(ub); v_list.append(ua); t_drive_l.append(td)
                has_sig_l.append(1 if a in dedup_sig else 0); cls_l.append(cid)

    n = len(coords)
    order = np.argsort(u_list, kind="mergesort")
    u_arr = np.asarray(u_list, dtype=np.int32)[order]
    indices = np.asarray(v_list, dtype=np.int32)[order]
    t_drive = np.asarray(t_drive_l, dtype=np.float32)[order]
    has_sig = np.asarray(has_sig_l, dtype=np.uint8)[order]
    cls_arr = np.asarray(cls_l, dtype=np.uint8)[order]
    t_free = (t_drive + has_sig * SIGNAL_DELAY_SEC).astype(np.float32)
    counts = np.bincount(u_arr, minlength=n)
    indptr = np.zeros(n + 1, dtype=np.int32)
    np.cumsum(counts, out=indptr[1:])

    GRAPH_DIR.mkdir(parents=True, exist_ok=True)
    out_p = GRAPH_DIR / f"{city_key}.npz"
    np.savez_compressed(
        out_p, coords=coords, indptr=indptr, indices=indices,
        t_free=t_free, t_drive=t_drive, has_sig=has_sig, cls=cls_arr,
        n_signals=np.int32(len(dedup_sig)),
    )
    print(f"[{city_key}] 建图完成: {n:,} 节点, {len(indices):,} 边, {len(dedup_sig):,} 去重红绿灯 ({time.perf_counter()-t0:.1f}s) -> {out_p}", flush=True)


def detect_surface_intersections(coords, u_all, indices, cls, has_sig):
    """物理推导补灯：识别地面干道(primary/secondary/tertiary: cls 4..9)的平面交叉口(无向邻居>=3)，80m 去重。"""
    n = len(coords)
    is_surf = (cls >= 4) & (cls <= 9)
    has_exp = np.zeros(n, dtype=bool)
    exp = cls <= 3
    has_exp[u_all[exp]] = True
    has_exp[indices[exp]] = True

    su, sv = u_all[is_surf], indices[is_surf]
    uniq = np.unique(np.minimum(su, sv).astype(np.int64) * n + np.maximum(su, sv).astype(np.int64))
    ua, ub = (uniq // n).astype(np.int32), (uniq % n).astype(np.int32)
    deg = np.bincount(ua, minlength=n) + np.bincount(ub, minlength=n)

    cand = np.where((deg >= 3) & (~has_exp))[0]
    if len(cand) == 0:
        return has_sig

    mlon, mlat = float(np.median(coords[:, 0])), float(np.median(coords[:, 1]))
    cos_lat = math.cos(math.radians(mlat))
    c_xy = np.column_stack([(coords[cand, 0] - mlon) * 111320.0 * cos_lat, (coords[cand, 1] - mlat) * 110540.0])
    tree = cKDTree(c_xy)
    adj = defaultdict(list)
    for i, j in tree.query_pairs(SIGNAL_DEDUP_M):
        adj[i].append(j)
        adj[j].append(i)

    visited = np.zeros(len(cand), dtype=bool)
    is_inter = np.zeros(n, dtype=bool)
    for idx_i in np.argsort(-deg[cand]):
        if visited[idx_i]:
            continue
        is_inter[cand[idx_i]] = True
        visited[idx_i] = True
        for j in adj.get(int(idx_i), ()):
            visited[j] = True

    auto_sig = np.where(is_surf & is_inter[indices], 1, 0).astype(np.uint8)
    return np.maximum(has_sig, auto_sig)


def upgrade_legacy_npz_in_memory(g, ref_wgs):
    coords, indptr, indices, cls = g["coords"], g["indptr"], g["indices"], g["cls"]
    clon, clat = ref_wgs
    cos_lat = math.cos(math.radians(clat))
    u_all = np.repeat(np.arange(len(indptr) - 1, dtype=np.int32), np.diff(indptr))
    edge_len = np.hypot(
        (coords[indices, 0] - coords[u_all, 0]) * 111320.0 * cos_lat,
        (coords[indices, 1] - coords[u_all, 1]) * 110540.0,
    ).astype(np.float32)

    if "t_drive" in g and "has_sig" in g:
        t_drive = g["t_drive"].astype(np.float32)
        has_sig = g["has_sig"]
    else:
        old_eff = np.array([90.0, 38.25, 61.2, 30.4, 33.6, 21.0, 22.3, 15.0, 16.8, 13.2, 14.4, 10.4, 8.25], dtype=np.float32)
        new_eff = np.array([DEFAULT_SPEED[k] * MAXSPEED_DISCOUNT[k] for k in CLASS_LIST], dtype=np.float32)
        t_old = g["t_free"]
        est_drive = edge_len / (old_eff[cls] / 3.6)
        est_sig = np.clip(t_old - est_drive, 0.0, 12.0)
        t_drive = (np.maximum(0.2, t_old - est_sig) * (old_eff / new_eff)[cls]).astype(np.float32)
        has_sig = (est_sig > 5.0).astype(np.uint8)

    merged_sig = detect_surface_intersections(coords, u_all, indices, cls, has_sig)
    t_free = (t_drive * FREEFLOW_PACE_FACTOR + merged_sig * SIGNAL_DELAY_SEC).astype(np.float32)
    return np.ascontiguousarray(t_free, dtype=np.float32), edge_len, u_all


def build_bpr_fields(coords, indptr, indices, cls, edge_len, u_all):
    """纯从 OSM 路网自发长出多中心空间负荷场 rho(x) 和自然潮汐方向 -∇ρ（无需城市中心坐标）。"""
    mlon, mlat = float(np.median(coords[:, 0])), float(np.median(coords[:, 1]))
    cos_lat = math.cos(math.radians(mlat))
    xy_km = np.column_stack([(coords[:, 0] - mlon) * 111.32 * cos_lat, (coords[:, 1] - mlat) * 110.54])

    RES = 0.5
    xmin, xmax = float(xy_km[:, 0].min()) - 2.0, float(xy_km[:, 0].max()) + 2.0
    ymin, ymax = float(xy_km[:, 1].min()) - 2.0, float(xy_km[:, 1].max()) + 2.0
    nx = max(16, int(math.ceil((xmax - xmin) / RES)))
    ny = max(16, int(math.ceil((ymax - ymin) / RES)))

    is_art = cls <= 8
    H, _, _ = np.histogram2d(
        xy_km[u_all[is_art], 0], xy_km[u_all[is_art], 1],
        bins=[nx, ny], range=[[xmin, xmin + nx * RES], [ymin, ymin + ny * RES]],
        weights=edge_len[is_art] / 1000.0,
    )
    kde = gaussian_filter(H, sigma=BPR_L_KM / RES)
    urban_vals = kde[kde > 0.5]
    p95 = float(np.percentile(urban_vals, 95)) if len(urban_vals) > 0 else float(kde.max() + 1e-6)
    rho_raw = np.maximum(0.0, kde / p95)
    rho_grid = np.power(np.tanh(rho_raw), BPR_GAMMA)

    kde_macro = gaussian_filter(H, sigma=max(8.0, BPR_L_KM * 2.0) / RES)
    gx, gy = np.gradient(-kde_macro, RES)
    gn = np.hypot(gx, gy) + 1e-6
    gx /= gn
    gy /= gn

    mid_x = 0.5 * (xy_km[u_all, 0] + xy_km[indices, 0])
    mid_y = 0.5 * (xy_km[u_all, 1] + xy_km[indices, 1])
    ix = np.clip(((mid_x - xmin) / RES).astype(np.int32), 0, nx - 1)
    iy = np.clip(((mid_y - ymin) / RES).astype(np.int32), 0, ny - 1)

    dx = xy_km[indices, 0] - xy_km[u_all, 0]
    dy = xy_km[indices, 1] - xy_km[u_all, 1]
    dn = np.hypot(dx, dy) + 1e-6
    grad_out = ((dx / dn) * gx[ix, iy] + (dy / dn) * gy[ix, iy]).astype(np.float32)

    rho_eff = np.ascontiguousarray(rho_grid[ix, iy].astype(np.float32) * BPR_BETA[cls], dtype=np.float32)
    tidal_eff = np.ascontiguousarray(np.where(cls <= 8, BPR_ALPHA * grad_out, 0.0), dtype=np.float32)

    nix = np.clip(((xy_km[:, 0] - xmin) / RES).astype(np.int32), 0, nx - 1)
    niy = np.clip(((xy_km[:, 1] - ymin) / RES).astype(np.int32), 0, ny - 1)
    node_rho = rho_raw[nix, niy].astype(np.float32)
    return rho_eff, tidal_eff, node_rho, xy_km, (mlon, mlat, cos_lat)


def dijkstra_static(indptr, indices, weights, start_idx, max_sec=MAX_SEC):
    n = len(indptr) - 1
    g = csr_matrix((weights, indices, indptr), shape=(n, n))
    return sp_dijkstra(g, directed=True, indices=int(start_idx), limit=max_sec)


def dijkstra_bpr(indptr, indices, t_free, rho_eff, tidal_eff, start_idx, depart_sec, q_curve, a_calib, max_sec=MAX_SEC):
    """原生 C -O3 并行安全的时变 BPR Dijkstra（自动释放 GIL + Jensen 均值守恒潮汐校正）。"""
    max_min = int(max_sec // 60) + 2
    ts_arr = np.array([tidal_sign(depart_sec + m * 60.0) for m in range(max_min)], dtype=np.float64)
    jensen = np.power(1.0 + 4.5 * (ts_arr * BPR_ALPHA) ** 2, -0.25)
    q_lut = np.ascontiguousarray(
        [float(np.interp(((depart_sec + m * 60.0) % 86400.0) / 3600.0, DIURNAL_HOURS, q_curve)) * jensen[m] for m in range(max_min)],
        dtype=np.float64,
    )
    if float(q_lut.max()) <= 1e-4:
        return dijkstra_static(indptr, indices, t_free, start_idx, max_sec=max_sec)

    ts_lut = np.ascontiguousarray(ts_arr, dtype=np.float64)
    n = len(indptr) - 1

    if _C_LIB is not None:
        out = np.empty(n, dtype=np.float64)
        _C_LIB.td_dijkstra_bpr(
            n,
            indptr.ctypes.data_as(ctypes.POINTER(ctypes.c_int32)),
            indices.ctypes.data_as(ctypes.POINTER(ctypes.c_int32)),
            t_free.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
            rho_eff.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
            tidal_eff.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
            int(start_idx), float(a_calib), float(max_sec),
            q_lut.ctypes.data_as(ctypes.POINTER(ctypes.c_double)),
            ts_lut.ctypes.data_as(ctypes.POINTER(ctypes.c_double)),
            max_min,
            out.ctypes.data_as(ctypes.POINTER(ctypes.c_double)),
        )
        return out

    # Pure Python fallback
    dist = np.full(n, np.inf, dtype=np.float64)
    dist[start_idx] = 0.0
    pq = [(0.0, int(start_idx))]
    heappop, heappush = heapq.heappop, heapq.heappush
    while pq:
        d, u = heappop(pq)
        if d > dist[u] or d > max_sec:
            continue
        mi = min(int(d // 60.0), max_min - 1)
        q, ts = q_lut[mi], ts_lut[mi]
        for e in range(indptr[u], indptr[u + 1]):
            vc = float(rho_eff[e]) * q * (1.0 + ts * float(tidal_eff[e]))
            if vc < 0.0:
                vc = 0.0
            vc2 = vc * vc
            nd = d + float(t_free[e]) * (1.0 + a_calib * vc2 * vc2)
            v = indices[e]
            if nd < dist[v] and nd <= max_sec:
                dist[v] = nd
                heappush(pq, (nd, v))
    return dist


def calibrate_a(indptr, indices, t_free, rho_eff, tidal_eff, node_rho, q_curve, target_1800):
    """在核心建成区（node_rho > CALIB_RHO_THRESHOLD）阻尼迭代自动校准标量 a，对齐 18:00 延时指数。"""
    urban = np.where((node_rho > CALIB_RHO_THRESHOLD) & (np.diff(indptr) > 0))[0]
    if len(urban) < 50:
        urban = np.where((node_rho > 0.75) & (np.diff(indptr) > 0))[0]
    rng = np.random.default_rng(42)
    starts = rng.choice(urban, size=min(10, len(urban)), replace=False)
    targets = rng.choice(urban, size=min(35, len(urban)), replace=False)

    f_dfs = {int(s): dijkstra_static(indptr, indices, t_free, int(s), max_sec=3600.0) for s in starts}
    a = 2.0
    cur_D = 1.0
    for _ in range(5):
        with ThreadPoolExecutor(max_workers=8) as ex:
            drs = list(ex.map(
                lambda s: dijkstra_bpr(indptr, indices, t_free, rho_eff, tidal_eff, int(s), 18 * 3600.0, q_curve, a, max_sec=10800.0),
                starts,
            ))
        f_tot, r_tot = 0.0, 0.0
        for s, dr in zip(starts, drs):
            df = f_dfs[int(s)]
            ok = np.isfinite(df[targets]) & (df[targets] > 240.0) & np.isfinite(dr[targets])
            f_tot += float(np.sum(df[targets][ok]))
            r_tot += float(np.sum(dr[targets][ok]))
        cur_D = r_tot / max(1.0, f_tot)
        ratio = (target_1800 - 1.0) / max(0.05, cur_D - 1.0)
        a = float(np.clip(a * (ratio ** 0.85), 0.10, 12.0))
        if abs(cur_D - target_1800) < 0.01:
            break
    print(f"[BPR 自动校准] a={a:.3f}（18:00 核心建成区延时 {cur_D:.3f} -> 目标 {target_1800}）", flush=True)
    return a


def rasterize_water_mask(water_geojson, origin_wgs, half_m, size):
    if not water_geojson.exists():
        return np.zeros((size, size), dtype=bool)
    fc = json.loads(water_geojson.read_text(encoding="utf-8"))
    if not fc.get("features"):
        return np.zeros((size, size), dtype=bool)
    aeqd = f"+proj=aeqd +lat_0={origin_wgs[1]} +lon_0={origin_wgs[0]} +datum=WGS84 +units=m +no_defs"
    to_local = Transformer.from_crs("EPSG:4326", aeqd, always_xy=True).transform
    polys = [transform(to_local, shape(f["geometry"])) for f in fc["features"]]
    u = unary_union(polys)
    img = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(img)
    scale = size / (2.0 * half_m)

    def draw_poly(poly):
        ext = [((x + half_m) * scale, (half_m - y) * scale) for x, y in poly.exterior.coords]
        draw.polygon(ext, fill=255)
        for hole in poly.interiors:
            pts = [((x + half_m) * scale, (half_m - y) * scale) for x, y in hole.coords]
            draw.polygon(pts, fill=0)

    geoms = list(u.geoms) if hasattr(u, "geoms") else [u]
    for g in geoms:
        if g.geom_type == "Polygon":
            draw_poly(g)
    return np.asarray(img) > 127


def export_field(tag, name, origin_wgs, coords, indptr, indices, dist, half_m, water_geojson, extra_meta):
    aeqd = f"+proj=aeqd +lat_0={origin_wgs[1]} +lon_0={origin_wgs[0]} +datum=WGS84 +units=m +no_defs"
    to_local = Transformer.from_crs("EPSG:4326", aeqd, always_xy=True)
    to_wgs = Transformer.from_crs(aeqd, "EPSG:4326", always_xy=True)

    reachable = np.isfinite(dist) & (dist <= MAX_SEC)
    rx, ry = to_local.transform(coords[reachable, 0], coords[reachable, 1])
    rt = dist[reachable]

    u_all = np.repeat(np.arange(len(indptr) - 1, dtype=np.int32), np.diff(indptr))
    both = reachable[u_all] & reachable[indices]
    eu, ev = u_all[both], indices[both]
    ux, uy = to_local.transform(coords[eu, 0], coords[eu, 1])
    vx, vy = to_local.transform(coords[ev, 0], coords[ev, 1])
    elens = np.hypot(vx - ux, vy - uy)
    long_e = elens > SAMPLE_STEP_M
    sx_l, sy_l, st_l = [rx], [ry], [rt]
    if np.any(long_e):
        for k in range(1, 10):
            m = elens > (k + 0.5) * SAMPLE_STEP_M
            if not np.any(m):
                break
            frac = (k * SAMPLE_STEP_M) / elens[m]
            sx_l.append(ux[m] + frac * (vx[m] - ux[m]))
            sy_l.append(uy[m] + frac * (vy[m] - uy[m]))
            st_l.append(dist[eu[m]] + frac * (dist[ev[m]] - dist[eu[m]]))

    sx = np.concatenate(sx_l)
    sy = np.concatenate(sy_l)
    st = np.concatenate(st_l)

    step = (2.0 * half_m) / SIZE
    xs = -half_m + (np.arange(SIZE) + 0.5) * step
    ys = half_m - (np.arange(SIZE) + 0.5) * step
    gx, gy = np.meshgrid(xs, ys)
    tree = cKDTree(np.column_stack([sx, sy]))
    d_m, idx = tree.query(np.column_stack([gx.ravel(), gy.ravel()]), distance_upper_bound=R_BUFFER_M, workers=-1)
    d_m = d_m.reshape(SIZE, SIZE)
    idx = idx.reshape(SIZE, SIZE)

    valid = np.isfinite(d_m) & (idx < len(st))
    t_grid = np.full((SIZE, SIZE), np.inf, dtype=np.float64)
    t_grid[valid] = st[idx[valid]] + d_m[valid] / V_ACCESS_MPS

    wmask = rasterize_water_mask(water_geojson, origin_wgs, half_m, SIZE)
    t_grid[wmask] = np.inf

    out_u16 = np.full((SIZE, SIZE), UNREACHABLE, dtype=np.uint16)
    ok = t_grid <= MAX_SEC
    out_u16[ok] = np.clip(np.round(t_grid[ok] * 10.0), 0, 36000).astype(np.uint16)

    OUT_FIELDS.mkdir(parents=True, exist_ok=True)
    png_path = OUT_FIELDS / f"{tag}.png"
    Image.fromarray(out_u16, mode="I;16").save(png_path, compress_level=6)

    px_area_km2 = (step * step) / 1e6
    rings = [round(float(np.sum(t_grid <= m * 60.0)) * px_area_km2, 1) for m in (10, 20, 30, 40, 50, 60)]
    min_lon, min_lat = to_wgs.transform(-half_m, -half_m)
    max_lon, max_lat = to_wgs.transform(half_m, half_m)
    meta = {
        "tag": tag, "name": name, "origin_wgs": list(origin_wgs),
        "size": SIZE, "meters_per_pixel": round(step, 3), "half_m": round(half_m, 1),
        "bbox_wgs": [round(min_lon, 5), round(min_lat, 5), round(max_lon, 5), round(max_lat, 5)],
        "ring_area_km2": rings,
        "engine": "BPR-v5 (b=4, L=4km, tanh^0.9, alpha=0.24/pm0.25, C-O3)",
        **extra_meta,
    }
    (OUT_FIELDS / f"{tag}.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    return meta


def run_city(city_key, depart_list, origin_filter=None, no_export=False):
    cfg = CITIES[city_key]
    npz_p = GRAPH_DIR / f"{city_key}.npz"
    if not npz_p.exists():
        raise FileNotFoundError(f"请先运行 --city {city_key} --build-graph 生成 {npz_p}")

    t0 = time.perf_counter()
    g = np.load(npz_p)
    coords = g["coords"]
    indptr = np.ascontiguousarray(g["indptr"], dtype=np.int32)
    indices = np.ascontiguousarray(g["indices"], dtype=np.int32)
    cls = g["cls"]
    t_free, edge_len, u_all = upgrade_legacy_npz_in_memory(g, cfg["bbox_center_wgs"])
    t_free = np.ascontiguousarray(t_free, dtype=np.float32)

    rho_eff, tidal_eff, node_rho, xy_km, (mlon, mlat, cos_lat) = build_bpr_fields(
        coords, indptr, indices, cls, edge_len, u_all
    )
    d_curve = cfg["diurnal_delay"]
    q_curve = np.power(np.maximum(0.0, d_curve - 1.0) / (float(d_curve.max()) - 1.0), 0.25)

    a_calib = calibrate_a(indptr, indices, t_free, rho_eff, tidal_eff, node_rho, q_curve, cfg["target_1800_delay"])
    print(f"[准备完成] 加载+KDE+校准共耗时 {time.perf_counter()-t0:.2f}s (C内核={'已启用' if _C_LIB else 'Python回退'})", flush=True)

    water_p = CACHE / "osm_water" / f"{cfg['adcode']}.geojson"
    tree = cKDTree(xy_km)

    for key, orig in cfg["origins"].items():
        if origin_filter and key not in origin_filter:
            continue
        ox, oy = (orig["wgs"][0] - mlon) * 111.32 * cos_lat, (orig["wgs"][1] - mlat) * 110.54
        _, start_idx = tree.query([ox, oy])

        t1 = time.perf_counter()
        d_free = dijkstra_static(indptr, indices, t_free, start_idx, max_sec=MAX_SEC)
        with ThreadPoolExecutor(max_workers=8) as ex:
            dists = list(ex.map(
                lambda t_str: dijkstra_bpr(indptr, indices, t_free, rho_eff, tidal_eff, int(start_idx), parse_hhmm(t_str), q_curve, a_calib, max_sec=MAX_SEC),
                depart_list,
            ))
        dists_by_t = dict(zip(depart_list, dists))
        print(f"\n=== {orig['name']}（{len(depart_list)} 个时刻并行算路耗时 {time.perf_counter()-t1:.2f}s）===", flush=True)

        header = f"  {'地标':8s}" + "".join(f" | {t:>6s}" for t in depart_list)
        print(header)
        for lm_name, llo, lla in cfg["landmarks"]:
            _, lidx = tree.query([(llo - mlon) * 111.32 * cos_lat, (lla - mlat) * 110.54])
            row = f"  {lm_name:8s}"
            for t_str in depart_list:
                v = dists_by_t[t_str][lidx]
                row += f" | {v/60.0:5.1f}m" if np.isfinite(v) else " |  >60m "
            print(row)

        if not no_export:
            aeqd = f"+proj=aeqd +lat_0={orig['wgs'][1]} +lon_0={orig['wgs'][0]} +datum=WGS84 +units=m +no_defs"
            to_local = Transformer.from_crs("EPSG:4326", aeqd, always_xy=True)
            rf = np.isfinite(d_free) & (d_free <= MAX_SEC)
            lx, ly = to_local.transform(coords[rf, 0], coords[rf, 1])
            half = float(max(np.max(np.abs(lx)), np.max(np.abs(ly))) + R_BUFFER_M) * (1.0 + PAD)

            area_line = "  1小时面积"
            for t_str in depart_list:
                tag = f"{key}_{fmt_hhmm(parse_hhmm(t_str))}"
                meta = export_field(
                    tag, f"{orig['name']} {t_str}", orig["wgs"], coords, indptr, indices,
                    dists_by_t[t_str], half, water_p,
                    {"depart": t_str, "bpr_a": round(a_calib, 3), "citation": cfg["report_citation"]},
                )
                area_line += f" | {meta['ring_area_km2'][-1]:5.0f}"
            print(area_line + " (km²)", flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--city", default="beijing", choices=list(CITIES.keys()))
    ap.add_argument("--build-graph", action="store_true")
    ap.add_argument("--run", action="store_true")
    ap.add_argument("--depart", nargs="+", default=["03:00", "08:00", "12:00", "18:00", "21:00"])
    ap.add_argument("--origins", nargs="*", default=None)
    ap.add_argument("--no-export", action="store_true")
    args = ap.parse_args()
    if args.build_graph:
        build_city_graph(args.city)
    if args.run:
        run_city(args.city, args.depart, set(args.origins) if args.origins else None, args.no_export)


if __name__ == "__main__":
    main()
