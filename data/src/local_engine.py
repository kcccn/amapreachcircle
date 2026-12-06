"""本地自建 OSM 路网等时圈引擎（不依赖 Mapbox API，100% 沿道路连续生长、保留真实空心与水域镂空）。

核心原理：
1. 从本地 data/raw/osm/china-latest.osm.pbf 提取全部可通行机动车道（motorway ~ residential，排除轮渡与封闭道路），
   按道路等级与 OSM maxspeed 赋典型自由流车速，并严格尊重单行道（oneway / roundabout）。
2. 用 scipy.sparse.csgraph.dijkstra（Cython C 级速度）从城市中心出发跑 60 分钟最短路，
   得到每条道路每个节点的精确到达秒数（0.00 ~ 3600.00 秒连续值，彻底消除 2 分钟/10 分钟阶梯感）。
3. 沿所有 60 分钟内可达路段按 200 m 加密采样，用 cKDTree 计算 1024×1024 栅格上每个像素到最近可达道路的距离，
   按接入半径 R_BUFFER = 800 m、末梢接入车速 20 km/h 得到连续到达时间场 T(x, y) = min(t_road + d / v_access)。
4. 剔除海面（china_land.geojson）与 OSM 二维大江大湖水面（data/cache/osm_water/{adcode}.geojson），
   自然保留山脉、丘陵、未通车区域的真实空心（彻底根治内江 40->42 分瞬间吞并 900 km² 的问题）。

输出格式与现有 SpreadingIsochrone.tsx 完全兼容：
  video/public/fields/{adcode}.png
  video/public/fields/{adcode}.json

用法（在 reach_engine conda 环境下运行）：
  python -X utf8 data/src/local_engine.py --cities 511000 440100
"""
import argparse
import csv
import json
import math
import re
import time
from pathlib import Path

import numpy as np
import osmium
from PIL import Image, ImageDraw
from pyproj import Transformer
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree
from shapely import make_valid
from shapely.geometry import box, shape
from shapely.ops import transform, unary_union

from config import CACHE, RAW, ROOT
from coord import gcj02_to_wgs84
from postprocess import load_land

PBF = RAW / "osm" / "china-latest.osm.pbf"
OUT_FIELDS = ROOT / "video" / "public" / "fields"
SIZE = 1024
PAD = 0.06
UNREACHABLE = 65535

# ---- 车速模型（km/h，不含实时路况的典型自由流平均车速，已考虑路口/弯道折减）----
DEFAULT_SPEED_KMH = {
    "motorway": 95.0,
    "motorway_link": 45.0,
    "trunk": 65.0,
    "trunk_link": 38.0,
    "primary": 45.0,
    "primary_link": 30.0,
    "secondary": 36.0,
    "secondary_link": 26.0,
    "tertiary": 28.0,
    "tertiary_link": 22.0,
    "unclassified": 24.0,
    "residential": 18.0,
    "living_street": 15.0,
}
EXCLUDE_ACCESS = {"no", "private", "military", "agricultural", "forestry"}

# ---- 路网到面积的物理接入半径（米）与末梢接入速度（m/s）----
R_BUFFER_M = 800.0
V_ACCESS_MPS = 20.0 / 3.6  # 20 km/h
SAMPLE_STEP_M = 200.0
MAX_SEC = 3600.0


def parse_maxspeed(raw_val, default_kmh):
    if not raw_val:
        return default_kmh
    m = re.search(r"(\d+)", raw_val)
    if not m:
        return default_kmh
    v = float(m.group(1))
    if "mph" in raw_val.lower():
        v *= 1.60934
    if v < 10 or v > 130:
        return default_kmh
    # 实际平均车速按限速的 88% 折减（含收费站/弯道/路口），上限 108 km/h
    return min(108.0, v * 0.88)


def haversine_m(lon1, lat1, lon2, lat2):
    """向量化快速距离估算（米，100 km 内误差 < 0.2%）。"""
    mid_lat = np.radians(0.5 * (lat1 + lat2))
    dx = (lon2 - lon1) * 111320.0 * np.cos(mid_lat)
    dy = (lat2 - lat1) * 110540.0
    return np.hypot(dx, dy)


def load_city_origins(adcodes):
    rows = {r["adcode"]: r for r in csv.DictReader((RAW / "cities.csv").open(encoding="utf-8"))}
    out = {}
    for ad in adcodes:
        r = rows[ad]
        lng_w, lat_w = gcj02_to_wgs84(float(r["lng_gcj"]), float(r["lat_gcj"]))
        out[ad] = {"adcode": ad, "name": r["name"], "lng": lng_w, "lat": lat_w}
    return out


def extract_city_graphs(cities, radius_deg=1.35):
    """一次扫描 PBF，同时为目标城市集合构建各自 130 km 视野内的有向道路图。"""
    boxes = {}
    for ad, c in cities.items():
        lon, lat = c["lng"], c["lat"]
        dlon = radius_deg / max(0.3, math.cos(math.radians(lat)))
        boxes[ad] = (lat - radius_deg, lon - dlon, lat + radius_deg, lon + dlon)  # s, w, n, e

    # 每个城市收集边：(u_osm, v_osm, u_lon, u_lat, v_lon, v_lat, sec)
    edges_u = {ad: [] for ad in cities}
    edges_v = {ad: [] for ad in cities}
    edges_w = {ad: [] for ad in cities}
    node_coords = {ad: {} for ad in cities}

    t0 = time.time()
    n_way = n_used = 0
    fp = (
        osmium.FileProcessor(str(PBF))
        .with_locations()
        .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
        .with_filter(osmium.filter.KeyFilter("highway"))
    )
    for o in fp:
        n_way += 1
        tags = o.tags
        hw = tags.get("highway")
        if hw not in DEFAULT_SPEED_KMH:
            continue
        if tags.get("access") in EXCLUDE_ACCESS or tags.get("motor_vehicle") in EXCLUDE_ACCESS:
            continue
        if tags.get("route") == "ferry":
            continue

        pts = []
        for nd in o.nodes:
            if nd.location.valid():
                pts.append((nd.ref, nd.location.lon, nd.location.lat))
        if len(pts) < 2:
            continue

        lons = [p[1] for p in pts]
        lats = [p[2] for p in pts]
        wmin, wmax, smin, smax = min(lons), max(lons), min(lats), max(lats)

        matched = []
        for ad, (s, w, n, e) in boxes.items():
            if not (wmax < w or wmin > e or smax < s or smin > n):
                matched.append(ad)
        if not matched:
            continue

        n_used += 1
        speed_kmh = parse_maxspeed(tags.get("maxspeed"), DEFAULT_SPEED_KMH[hw])
        speed_mps = speed_kmh / 3.6

        ow = tags.get("oneway", "")
        is_oneway = ow in ("yes", "1", "true") or (hw in ("motorway", "motorway_link") and ow != "no") or tags.get("junction") == "roundabout"
        is_reverse = ow == "-1"

        seg_u, seg_v, seg_t = [], [], []
        for i in range(len(pts) - 1):
            id1, x1, y1 = pts[i]
            id2, x2, y2 = pts[i + 1]
            dist = float(haversine_m(x1, y1, x2, y2))
            if dist <= 0.1:
                continue
            dt = dist / speed_mps
            if is_reverse:
                seg_u.append(id2); seg_v.append(id1); seg_t.append(dt)
            elif is_oneway:
                seg_u.append(id1); seg_v.append(id2); seg_t.append(dt)
            else:
                seg_u.append(id1); seg_v.append(id2); seg_t.append(dt)
                seg_u.append(id2); seg_v.append(id1); seg_t.append(dt)

        for ad in matched:
            nc = node_coords[ad]
            for nid, x, y in pts:
                if nid not in nc:
                    nc[nid] = (x, y)
            edges_u[ad].extend(seg_u)
            edges_v[ad].extend(seg_v)
            edges_w[ad].extend(seg_t)

        if n_way % 500000 == 0:
            print(f"  扫描 highway {n_way:,} 条，命中 {n_used:,} 条，用时 {time.time() - t0:.0f}s", flush=True)

    print(f"PBF 路网构图扫描完成，用时 {time.time() - t0:.0f}s", flush=True)
    return node_coords, edges_u, edges_v, edges_w


def polys_of(g):
    if g.is_empty:
        return []
    if g.geom_type == "Polygon":
        return [g]
    return [p for p in getattr(g, "geoms", []) if p.geom_type == "Polygon"]


def rasterize(geom_local, w, h, xmin, ymax, mpp):
    img = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(img)

    def px(coords):
        return [((x - xmin) / mpp, (ymax - y) / mpp) for x, y in coords]

    for p in polys_of(geom_local):
        d.polygon(px(p.exterior.coords), fill=1)
        for ring in p.interiors:
            d.polygon(px(ring.coords), fill=0)
    return np.array(img, dtype=bool)


def solve_city(ad, info, nc, eu, ev, ew, land_wgs):
    t0 = time.time()
    nids = list(nc.keys())
    id2idx = {nid: i for i, nid in enumerate(nids)}
    n_nodes = len(nids)
    coords = np.array([nc[nid] for nid in nids], dtype=np.float64)  # (N, 2) lon, lat

    u_idx = np.fromiter((id2idx[x] for x in eu), dtype=np.int32, count=len(eu))
    v_idx = np.fromiter((id2idx[x] for x in ev), dtype=np.int32, count=len(ev))
    w_sec = np.array(ew, dtype=np.float32)

    graph = csr_matrix((w_sec, (u_idx, v_idx)), shape=(n_nodes, n_nodes))

    # 局部方位等距投影（以城市中心为原点）
    lon0, lat0 = info["lng"], info["lat"]
    aeqd = f"+proj=aeqd +lat_0={lat0} +lon_0={lon0} +datum=WGS84 +units=m +no_defs"
    to_local = Transformer.from_crs("EPSG:4326", aeqd, always_xy=True)
    nx_m, ny_m = to_local.transform(coords[:, 0], coords[:, 1])
    xy_m = np.column_stack([nx_m, ny_m])

    # 吸附起点到最近道路节点
    node_tree = cKDTree(xy_m)
    snap_m, start_idx = node_tree.query([0.0, 0.0])

    # 60 分钟 Dijkstra 最短路
    dist_sec = dijkstra(graph, directed=True, indices=int(start_idx), limit=MAX_SEC)
    reach_mask = np.isfinite(dist_sec) & (dist_sec <= MAX_SEC)
    n_reach = int(reach_mask.sum())

    # 收集所有可达路段并在路段上按 200 m 加密采样（连续时间！）
    edge_ok = reach_mask[u_idx] & reach_mask[v_idx]
    ru, rv = u_idx[edge_ok], v_idx[edge_ok]
    p1 = xy_m[ru]
    p2 = xy_m[rv]
    t1 = dist_sec[ru]
    t2 = dist_sec[rv]
    seg_len = np.hypot(p2[:, 0] - p1[:, 0], p2[:, 1] - p1[:, 1])

    # 至少保留所有可达节点
    samp_x = [xy_m[reach_mask, 0]]
    samp_y = [xy_m[reach_mask, 1]]
    samp_t = [dist_sec[reach_mask]]

    # 对长度 > SAMPLE_STEP_M 的路段插值中点
    long_idx = np.where(seg_len > SAMPLE_STEP_M)[0]
    for idx in long_idx:
        steps = int(seg_len[idx] // SAMPLE_STEP_M)
        if steps <= 0:
            continue
        fs = np.linspace(0.0, 1.0, steps + 2)[1:-1]
        samp_x.append(p1[idx, 0] + (p2[idx, 0] - p1[idx, 0]) * fs)
        samp_y.append(p1[idx, 1] + (p2[idx, 1] - p1[idx, 1]) * fs)
        samp_t.append(t1[idx] + (t2[idx] - t1[idx]) * fs)

    sx = np.concatenate(samp_x)
    sy = np.concatenate(samp_y)
    st = np.concatenate(samp_t)

    # 对称视野（保证起点在中心）
    half = float(max(np.max(np.abs(sx)), np.max(np.abs(sy))) + R_BUFFER_M) * (1.0 + PAD)
    mpp = 2.0 * half / SIZE
    xmin, ymax = -half, half

    # 栅格化连续到达时间场：每个像素查询最近 4 个可达道路采样点（半径 R_BUFFER_M 内）
    gx = xmin + (np.arange(SIZE) + 0.5) * mpp
    gy = ymax - (np.arange(SIZE) + 0.5) * mpp
    GX, GY = np.meshgrid(gx, gy)
    grid_pts = np.column_stack([GX.ravel(), GY.ravel()])

    samp_tree = cKDTree(np.column_stack([sx, sy]))
    dists, idxs = samp_tree.query(grid_pts, k=4, distance_upper_bound=R_BUFFER_M, workers=-1)
    n_samp = len(st)
    # 计算到最近 4 个道路点的最小到达时间（秒）：t_road + dist / v_access
    valid = idxs < n_samp
    safe_idx = np.where(valid, idxs, 0)
    cand_t = np.where(valid, st[safe_idx] + dists / V_ACCESS_MPS, np.inf)
    best_sec = np.min(cand_t, axis=1).reshape(SIZE, SIZE)
    T_min = np.where(best_sec <= MAX_SEC, best_sec / 60.0, np.nan)

    # 裁剪到中国陆地（剔除海面）
    inv = Transformer.from_crs(aeqd, "EPSG:4326", always_xy=True)
    corners = [inv.transform(x, y) for x in (-half * 1.1, half * 1.1) for y in (-half * 1.1, half * 1.1)]
    lons_c, lats_c = zip(*corners)
    gbox = box(min(lons_c), min(lats_c), max(lons_c), max(lats_c))
    land_clip = land_wgs.intersection(gbox)
    if not land_clip.is_empty:
        land_local = transform(lambda x, y: to_local.transform(x, y), land_clip)
        land_mask = rasterize(land_local, SIZE, SIZE, xmin, ymax, mpp)
        T_min[~land_mask] = np.nan

    # 挖空 OSM 二维大江大湖水面（若存在）
    water_p = CACHE / "osm_water" / f"{ad}.geojson"
    if water_p.exists():
        wd = json.loads(water_p.read_text(encoding="utf-8"))
        if wd.get("features"):
            wg = unary_union([shape(f["geometry"]) for f in wd["features"]])
            w_local = transform(lambda x, y: to_local.transform(x, y), wg)
            w_mask = rasterize(w_local, SIZE, SIZE, xmin, ymax, mpp)
            T_min[w_mask] = np.nan

    # 编码为 16 位 PNG（与 SpreadingIsochrone.tsx 100% 兼容）
    v = np.where(np.isnan(T_min), UNREACHABLE, np.clip(np.round(T_min * 1000.0), 0, 60000)).astype(np.uint16)
    rgba = np.zeros((SIZE, SIZE, 4), dtype=np.uint8)
    rgba[..., 0] = (v >> 8).astype(np.uint8)
    rgba[..., 1] = (v & 255).astype(np.uint8)
    rgba[..., 3] = 255
    OUT_FIELDS.mkdir(parents=True, exist_ok=True)
    Image.fromarray(rgba, "RGBA").save(OUT_FIELDS / f"{ad}.png", optimize=True)

    # 计算每 2 分钟精确面积曲线（用于数字滚动与核查）
    px_area_km2 = (mpp * mpp) / 1e6
    minutes = list(range(2, 62, 2))
    areas = [round(float(np.sum(T_min <= m)) * px_area_km2, 1) for m in minutes]

    meta = {
        "adcode": ad,
        "name": info["name"],
        "engine": "local_osm_dijkstra",
        "r_buffer_m": R_BUFFER_M,
        "center_wgs": [round(lon0, 6), round(lat0, 6)],
        "aeqd": aeqd,
        "width": SIZE,
        "height": SIZE,
        "xmin_m": xmin,
        "ymax_m": ymax,
        "meters_per_pixel": mpp,
        "origin_px": [SIZE // 2, SIZE // 2],
        "minutes": minutes,
        "ring_area_km2": areas,
        "snap_m": round(float(snap_m), 1),
        "reachable_nodes": n_reach,
        "encoding": "v = R*256 + G; minutes = v/1000; v==65535 -> unreachable",
    }
    (OUT_FIELDS / f"{ad}.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
    print(
        f"{ad} {info['name']}: 60分钟={areas[-1]:.1f} km²  吸附={snap_m:.0f}m  可达节点={n_reach:,}  视野={2*half/1000:.0f}km  用时={time.time()-t0:.1f}s",
        flush=True,
    )
    return meta


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cities", nargs="+", required=True, help="城市 adcode 列表，如 511000 440100")
    args = ap.parse_args()

    cities = load_city_origins(args.cities)
    land_wgs = load_land(RAW / "china_land.geojson")
    node_coords, edges_u, edges_v, edges_w = extract_city_graphs(cities)

    for ad in args.cities:
        meta = solve_city(ad, cities[ad], node_coords[ad], edges_u[ad], edges_v[ad], edges_w[ad], land_wgs)
        # 打印每 2 分钟增量检查是否平滑无突增
        prev = 0.0
        max_jump = max((a - prev, m, prev := a)[0] for m, a in zip(meta["minutes"], meta["ring_area_km2"]))
        print(f"   最大单 2 分钟增量: +{max_jump:.1f} km²")


if __name__ == "__main__":
    main()
