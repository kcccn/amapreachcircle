"""
Beijing Metro & 10-Min Walkshed Engine (OSM-based Multi-Modal Graph)
====================================================================
Extracts from local `data/raw/osm/china-latest.osm.pbf`:
  1. All operating Beijing metro / light-rail / monorail / tram lines,
     stations, ordered stop sequences, official line colors, and 1,100+
     real `railway=subway_entrance` locations.
  2. Full Beijing pedestrian walking network (excluding motorways/trunks
     without sidewalks so ring roads & expressways act as real physical
     barriers).
  3. Multi-source Dijkstra from every real subway entrance across the
     walking network to compute:
       - High-res (512x448, ~125m) real walking time to nearest 2 stations
       - Number of distinct metro lines reachable within 10 min walk
       - Exact 10-min real walkshed coverage vs. naive 800m Euclidean circle
         coverage inside 2nd / 3rd / 4th / 5th / 6th Ring Roads
  4. Calibrated station-to-station metro travel time graph (line-specific
     cruise speed + dwell + platform-distance-based transfer penalty).

Outputs to `web/data/beijing_metro/`:
  - `metro_graph.json`   (lines, stations, entrances, edges, ring stats, landmarks)
  - `walk_grid.bin`      (512x448x7 uint8: st0_lo, st0_hi, w0_q, st1_lo, st1_hi, w1_q, lines10)
"""
from __future__ import annotations

import argparse
import gc
import gzip
import heapq
import json
import math
import os
import re
import sys
import time
from collections import defaultdict
from pathlib import Path

import numpy as np
import osmium
from scipy.ndimage import binary_fill_holes, distance_transform_edt, label
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components, dijkstra as sp_dijkstra
from scipy.spatial import cKDTree

from coord import wgs84_to_gcj02

ROOT = Path(__file__).resolve().parents[2]
PBF = ROOT / "data" / "raw" / "osm" / "china-latest.osm.pbf"

# Per-station local high-res walk patch: covers everything reachable within 30 min walking.
PATCH_SIZE = 200
PATCH_HALF_M = 3125.0
PATCH_STEP_MIN = 0.125     # 0..240 -> 0..30.0 min (7.5 s precision), 255 = unreachable
PATCH_MAX_SNAP_M = 450.0   # allow snapping into 600-900m compound/campus interiors missing OSM paths
OFFROAD_DETOUR = 1.35      # detour penalty for off-road straight-line snap segments

GRID_W, GRID_H = 512, 448

BEIJING_LINE_COLORS = {
    "大兴机场线": "#3F48CC", "燕房线": "#D85F26", "S1线": "#A45A2A", "亦庄T1线": "#E5005A",
    "西郊线": "#D22630", "1号线/八通线": "#A12830", "2号线": "#00529B", "3号线": "#D90627",
    "4号线/大兴线": "#008994", "5号线": "#AE005F", "6号线": "#BB8900", "7号线": "#FFC66E",
    "8号线": "#00997A", "9号线": "#87D300", "10号线": "#178ABB", "11号线": "#ED796A",
    "12号线": "#9B5A1A", "13号线": "#F9E700", "14号线": "#D4A7A1", "15号线": "#653279",
    "16号线": "#6DA843", "17号线": "#00A9A9", "18号线": "#5554A2", "19号线": "#D6AAC1",
    "房山线": "#D85F26", "昌平线": "#D47DAA", "亦庄线": "#D61572", "首都机场线": "#9B91B1",
}

BEIJING_SPEED_PROFILE = {
    "大兴机场线": (125.0, 40.0, 270.0), "首都机场线": (95.0, 40.0, 270.0),
    "19号线": (88.0, 35.0, 150.0), "17号线": (75.0, 32.0, 150.0),
    "昌平线": (70.0, 32.0, 150.0), "房山线": (70.0, 32.0, 150.0),
    "燕房线": (62.0, 30.0, 180.0), "亦庄线": (62.0, 30.0, 150.0),
    "15号线": (68.0, 32.0, 150.0), "16号线": (66.0, 32.0, 150.0),
    "6号线": (68.0, 32.0, 120.0), "12号线": (62.0, 32.0, 150.0),
    "3号线": (62.0, 32.0, 150.0), "18号线": (62.0, 32.0, 150.0),
    "S1线": (55.0, 30.0, 180.0), "西郊线": (32.0, 30.0, 240.0),
    "亦庄T1线": (28.0, 30.0, 240.0),
}

SHANGHAI_LINE_COLORS = {
    "1号线": "#E4002B", "2号线": "#97D700", "3号线": "#FFD100", "4号线": "#5F259F",
    "5号线": "#AC4FC6", "6号线": "#D9017A", "7号线": "#FF6900", "8号线": "#009FDF",
    "9号线": "#71C5E8", "10号线": "#C1A7E2", "11号线": "#76232F", "12号线": "#007B5F",
    "13号线": "#EF95CF", "14号线": "#827A04", "15号线": "#BBA786", "16号线": "#2CD5C4",
    "17号线": "#C09C83", "18号线": "#D6A461", "浦江线": "#999999",
    "磁浮线": "#009090", "市域机场线": "#2B5B84",
}

SHANGHAI_SPEED_PROFILE = {
    "磁浮线": (240.0, 45.0, 600.0),
    "市域机场线": (140.0, 40.0, 450.0),
    "16号线": (82.0, 32.0, 180.0),
    "17号线": (70.0, 32.0, 180.0),
    "11号线": (64.0, 32.0, 150.0),
    "14号线": (62.0, 32.0, 150.0),
    "15号线": (62.0, 32.0, 150.0),
    "18号线": (62.0, 32.0, 150.0),
    "5号线": (54.0, 30.0, 180.0),
    "浦江线": (42.0, 28.0, 180.0),
}

SHANGHAI_LANDMARKS_WGS = [
    ("zhangjiang", "张江高科", "科技园区", (121.5877, 31.2019)),
    ("caohejing", "漕河泾开发区", "科技园区", (121.4008, 31.1705)),
    ("zizhu", "紫竹高新区", "科技园区", (121.4545, 31.0285)),
    ("shibei", "市北高新", "科技园区", (121.4563, 31.2980)),
    ("people_sq", "人民广场", "核心商圈", (121.4737, 31.2304)),
    ("lujiazui", "陆家嘴", "核心商圈", (121.5017, 31.2382)),
    ("xujiahui", "徐家汇", "核心商圈", (121.4368, 31.1956)),
    ("jingansi", "静安寺", "核心商圈", (121.4465, 31.2236)),
    ("shijidadao", "世纪大道", "核心商圈", (121.5272, 31.2290)),
    ("xintiandi", "新天地", "核心商圈", (121.4751, 31.2165)),
    ("wujiaochang", "五角场", "核心商圈", (121.5146, 31.3001)),
    ("zhongshan", "中山公园", "通勤居住", (121.4170, 31.2181)),
    ("xinzhuang", "莘庄", "通勤居住", (121.3853, 31.1112)),
    ("jiading", "嘉定新城", "通勤居住", (121.2545, 31.3296)),
    ("songjiang", "松江新城", "通勤居住", (121.2306, 31.0308)),
    ("dishuihu", "滴水湖", "通勤居住", (121.9316, 30.9073)),
    ("hongqiao", "虹桥火车站", "交通枢纽", (121.3202, 31.1941)),
    ("pudong_ap", "浦东国际机场", "交通枢纽", (121.8057, 31.1497)),
    ("sh_station", "上海火车站", "交通枢纽", (121.4557, 31.2495)),
    ("sh_south", "上海南站", "交通枢纽", (121.4294, 31.1538)),
]

CITY_CONFIGS = {
    "beijing": {
        "city_id": "beijing",
        "city_name": "北京",
        "out_dir": ROOT / "web" / "data" / "beijing_metro",
        "cache_dir": ROOT / "data" / "cache" / "metro",
        "walk_cache_name": "beijing_walk.npz",
        "grid_bbox": (116.02, 116.78, 39.66, 40.26),
        "osm_bbox": (115.90, 116.90, 39.48, 40.35),
        "patch_cos_lat": math.cos(math.radians(39.95)),
        "center_wgs": (116.3974, 39.9087),
        "ring_bounds_km": [
            ("二环内", 4.4),
            ("三环内", 7.1),
            ("四环内", 9.8),
            ("五环内", 14.6),
            ("六环内", 24.5),
        ],
        "exclude_rel_ids": {
            17775265,  # 北京雄安R1线 (under construction)
            1667272, 1667273,  # 八通线 alone
            2082917, 2082918,  # 4号线 alone
            1355484, 2684710,  # 大兴线 alone
        },
        "include_rel_ids": set(),
        "closed_station_names": {"福寿岭"},
        "line_colors": BEIJING_LINE_COLORS,
        "speed_profile": BEIJING_SPEED_PROFILE,
        "default_speed": (56.0, 32.0, 120.0),
        "rail_station_suffixes": ("火车站", "北京站", "北京西站", "北京南站", "北京北站", "北京朝阳站", "丰台站", "清河站", "通州西站"),
        "station_aliases": {
            "2号航站楼": "2号航站楼",
            "3号航站楼": "3号航站楼",
            "大兴机场": "大兴机场",
            "北京丰台": "丰台站",
            "丰台": "丰台站",
        },
        "keywords": ("北京", "Beijing", "燕房", "房山", "昌平", "亦庄", "大兴机场", "首都机场", "西郊"),
    },
    "shanghai": {
        "city_id": "shanghai",
        "city_name": "上海",
        "out_dir": ROOT / "web" / "data" / "shanghai_metro",
        "cache_dir": ROOT / "data" / "cache" / "metro_shanghai",
        "walk_cache_name": "shanghai_walk.npz",
        "grid_bbox": (121.10, 121.85, 30.92, 31.45),
        "osm_bbox": (120.82, 122.05, 30.80, 31.52),
        "patch_cos_lat": math.cos(math.radians(31.23)),
        "center_wgs": (121.4737, 31.2304),
        "ring_bounds_km": [
            ("内环内", 4.8),
            ("中环内", 8.8),
            ("外环内", 14.2),
            ("郊环内", 28.0),
        ],
        "exclude_rel_ids": {
            14974356, 14974357,  # 1号线短交路 (上海火车站 <-> 莘庄)
            10241348, 10241349,  # 16号线大站车
            13618691, 13618692,  # 16号线直达车
            14660487, 14660488, 14660489, 14660490,  # 浦东机场捷运内部线
        },
        "include_rel_ids": {
            9786758, 443258,     # 磁浮线
            18468815, 16404066,  # 市域机场线
        },
        "closed_station_names": set(),
        "line_colors": SHANGHAI_LINE_COLORS,
        "speed_profile": SHANGHAI_SPEED_PROFILE,
        "default_speed": (54.0, 32.0, 120.0),
        "rail_station_suffixes": ("火车站", "上海站", "上海火车站", "上海南站", "虹桥火车站", "上海西站", "上海松江站", "金山卫站"),
        "station_aliases": {
            "虹桥1号航站楼": "虹桥1号航站楼",
            "虹桥2号航站楼": "虹桥2号航站楼",
            "浦东1号2号航站楼": "浦东1号2号航站楼",
            "浦东国际机场": "浦东1号2号航站楼",
        },
        "network_match": "上海地铁",
        "mask_water": True,
    },
}

WALK_SPEED_MPS = 800.0 / 600.0  # 4.8 km/h (800m real network walk in 10 min)
STEPS_SPEED_MPS = 0.90          # stairs / footbridges
BOARDING_PENALTY_SEC = 210      # 3.5 min (security check + entry walk + avg wait)
EGRESS_PENALTY_SEC = 75         # 1.25 min (platform to street exit gate)

WALKABLE_HIGHWAYS = {
    "footway", "pedestrian", "path", "steps", "living_street",
    "residential", "unclassified", "service", "tertiary", "tertiary_link",
    "secondary", "secondary_link", "primary", "primary_link",
    "trunk", "trunk_link", "track", "cycleway", "road",
}


def haversine_m(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    rlat1 = math.radians(lat1)
    rlat2 = math.radians(lat2)
    dlat = rlat2 - rlat1
    dlon = math.radians(lon2 - lon1)
    a = math.sin(dlat / 2) ** 2 + math.cos(rlat1) * math.cos(rlat2) * math.sin(dlon / 2) ** 2
    return 6371000.0 * 2.0 * math.asin(min(1.0, math.sqrt(a)))


def clean_line_name(raw_name: str, ref: str, city_id: str) -> str:
    s = raw_name.strip()
    if city_id == "shanghai":
        for pat, label_out in [
            (r"浦江线", "浦江线"),
            (r"磁浮", "磁浮线"),
            (r"市域机场", "市域机场线"),
        ]:
            if re.search(pat, s) or re.search(pat, ref or ""):
                return label_out
        m = re.search(r"(\d+号线)", s)
        if m:
            return m.group(1)
        if ref and re.fullmatch(r"\d+", ref.strip()):
            return f"{ref.strip()}号线"
        return s.split(":")[0].split("：")[0].strip()

    for pat, label_out in [
        (r"1号线/八通线", "1号线/八通线"),
        (r"4号线/大兴线", "4号线/大兴线"),
        (r"大兴机场线", "大兴机场线"),
        (r"首都机场线", "首都机场线"),
        (r"亦庄T1线", "亦庄T1线"),
        (r"西郊线", "西郊线"),
        (r"S1线", "S1线"),
        (r"燕房线", "燕房线"),
        (r"房山线", "房山线"),
        (r"昌平线", "昌平线"),
        (r"亦庄线", "亦庄线"),
    ]:
        if re.search(pat, s):
            return label_out
    m = re.search(r"(\d+号线)", s)
    if m:
        return m.group(1)
    return s.split(":")[0].split("：")[0].strip()


def normalize_station_name(name: str, cfg: dict) -> str:
    s = name.strip()
    s = re.sub(r"[（(][^）)]*[）)]", "", s).strip()
    if s.endswith("站") and not any(s.endswith(k) for k in cfg["rail_station_suffixes"]):
        s = s[:-1]
    return cfg["station_aliases"].get(s, s)


def seq_path_len(seq) -> float:
    return sum(
        haversine_m(seq[i][1], seq[i][2], seq[i + 1][1], seq[i + 1][2])
        for i in range(len(seq) - 1)
    )


def reorder_linear_seq(seq):
    """OSM route relations usually list stops in travel order, but occasionally do not.

    Line 1's westbound relation currently ends `… 八宝山, 古城, 苹果园, 福寿岭, 八角游乐园`:
    八角游乐园 (east of 古城) was appended after the 福寿岭 branch, which would create bogus
    passenger edges 苹果园↔福寿岭↔八角游乐园. For linear (non-loop) lines, solve a
    nearest-neighbour tour from either end; if it is >=3% shorter than the listed order, the
    listing is scrambled and the tour is used. Loop lines (2号线, 10号线) are left as-is.
    """
    n = len(seq)
    if n < 4:
        return seq
    if haversine_m(seq[0][1], seq[0][2], seq[-1][1], seq[-1][2]) < 1500.0:
        return seq  # loop line: no endpoints for a path tour, member order is already the loop order

    def nn(start: int):
        left = list(range(n))
        left.remove(start)
        order = [start]
        while left:
            cur = order[-1]
            nxt = min(left, key=lambda k: haversine_m(seq[cur][1], seq[cur][2], seq[k][1], seq[k][2]))
            order.append(nxt)
            left.remove(nxt)
        return [seq[k] for k in order]

    cur_len = seq_path_len(seq)
    best = min((nn(0), nn(n - 1)), key=seq_path_len)
    return best if seq_path_len(best) < cur_len * 0.97 else seq


def rdp_simplify(pts: list[tuple[float, float]], eps_deg: float = 0.00022) -> list[tuple[float, float]]:
    """Ramer-Douglas-Peucker polyline simplification (~20m at eps_deg=0.00022)."""
    if len(pts) <= 2:
        return pts
    # Iterative RDP to avoid recursion limits
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    eps2 = eps_deg * eps_deg
    while stack:
        s, e = stack.pop()
        if e - s <= 1:
            continue
        x1, y1 = pts[s]
        x2, y2 = pts[e]
        dx, dy = x2 - x1, y2 - y1
        len2 = dx * dx + dy * dy
        max_d2 = -1.0
        idx = -1
        for i in range(s + 1, e):
            px, py = pts[i]
            if len2 == 0.0:
                d2 = (px - x1) ** 2 + (py - y1) ** 2
            else:
                t = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / len2))
                qx, qy = x1 + t * dx, y1 + t * dy
                d2 = (px - qx) ** 2 + (py - qy) ** 2
            if d2 > max_d2:
                max_d2 = d2
                idx = i
        if max_d2 > eps2 and idx != -1:
            keep[idx] = True
            stack.append((s, idx))
            stack.append((idx, e))
    return [pts[i] for i, k in enumerate(keep) if k]


def clean_entrance_label(ref: str, name: str) -> str:
    """Extract compact exit label like A, B1, C, D2, 西北口."""
    r = (ref or "").strip()
    if r and len(r) <= 5:
        return r
    m = re.search(r"([A-Za-z]\d?)\s*口?", name or "")
    if m:
        return m.group(1).upper()
    m2 = re.search(r"(东南|西南|东北|西北|东|西|南|北)口", name or "")
    if m2:
        return m2.group(1)
    return ""


def ensure_city_pbf(cfg: dict) -> Path:
    """Clip the 1.65 GB national PBF to a small city bbox PBF once so flex_mem never scans all of China."""
    cache_dir = cfg["cache_dir"]
    cache_dir.mkdir(parents=True, exist_ok=True)
    city_pbf = cache_dir / f"{cfg['city_id']}.osm.pbf"
    if city_pbf.exists():
        return city_pbf

    osm_lon0, osm_lon1, osm_lat0, osm_lat1 = cfg["osm_bbox"]
    pad = 0.03
    lon0, lon1 = osm_lon0 - pad, osm_lon1 + pad
    lat0, lat1 = osm_lat0 - pad, osm_lat1 + pad
    tmp_pbf = city_pbf.with_suffix(".tmp.pbf")
    if tmp_pbf.exists():
        tmp_pbf.unlink()

    print(f"[0/4] Pruning {PBF.name} -> {city_pbf.name} ({lon0:.2f}..{lon1:.2f}, {lat0:.2f}..{lat1:.2f})...", flush=True)
    t0 = time.time()
    in_box_nodes = set()
    n_nodes = n_ways = n_rels = 0
    writer = osmium.SimpleWriter(str(tmp_pbf))
    gc.disable()
    try:
        for obj in osmium.FileProcessor(str(PBF)):
            if obj.is_node():
                loc = obj.location
                if loc.valid() and lon0 <= loc.lon <= lon1 and lat0 <= loc.lat <= lat1:
                    in_box_nodes.add(obj.id)
                    writer.add_node(obj)
                    n_nodes += 1
            elif obj.is_way():
                tags = obj.tags
                if not ("railway" in tags or tags.get("highway") in WALKABLE_HIGHWAYS):
                    continue
                if any(nd.ref in in_box_nodes for nd in obj.nodes):
                    writer.add_way(obj)
                    n_ways += 1
            elif obj.is_relation():
                if obj.tags.get("route") in ("subway", "light_rail", "monorail", "tram", "train"):
                    writer.add_relation(obj)
                    n_rels += 1
    finally:
        gc.enable()
        writer.close()

    os.replace(tmp_pbf, city_pbf)
    print(f"    Pruned city PBF in {time.time()-t0:.1f}s ({city_pbf.stat().st_size / 1024 / 1024:.1f} MB: {n_nodes:,} nodes, {n_ways:,} ways, {n_rels:,} rels)", flush=True)
    return city_pbf


def extract_metro_from_pbf(cfg: dict):
    city_pbf = ensure_city_pbf(cfg)
    city_id = cfg["city_id"]
    osm_lon0, osm_lon1, osm_lat0, osm_lat1 = cfg["osm_bbox"]
    exclude_rel_ids = cfg["exclude_rel_ids"]
    include_rel_ids = cfg["include_rel_ids"]
    closed_station_names = cfg["closed_station_names"]
    line_colors = cfg["line_colors"]
    speed_profile = cfg["speed_profile"]
    default_speed = cfg["default_speed"]
    cos_lat = cfg["patch_cos_lat"]

    print(f"[1/4] Extracting {cfg['city_name']} ({city_id}) metro relations, real tracks, stations, and entrances from PBF...", flush=True)
    t0 = time.time()
    gc.disable()

    # Pass A: collect relevant relations & station/entrance nodes
    raw_rels = []
    needed_node_ids = set()
    needed_way_ids = set()
    station_nodes = {}   # nid -> (lon, lat, name)
    entrance_nodes = []  # (nid, lon, lat, name, ref)

    for obj in osmium.FileProcessor(str(city_pbf)).with_filter(osmium.filter.KeyFilter("route", "railway", "public_transport")):
        if obj.is_node():
            loc = obj.location
            if not loc.valid():
                continue
            if not (osm_lon0 <= loc.lon <= osm_lon1 and osm_lat0 <= loc.lat <= osm_lat1):
                continue
            rw = obj.tags.get("railway", "")
            pt = obj.tags.get("public_transport", "")
            if rw == "subway_entrance":
                entrance_nodes.append((
                    obj.id, loc.lon, loc.lat,
                    obj.tags.get("name", ""), obj.tags.get("ref", "")
                ))
            elif rw in ("station", "stop", "halt", "tram_stop") or pt in ("stop_position", "station"):
                station_nodes[obj.id] = (loc.lon, loc.lat, obj.tags.get("name", ""))
        elif obj.is_relation():
            if obj.id in exclude_rel_ids:
                continue
            rt = obj.tags.get("route", "")
            name = obj.tags.get("name", "")
            net = obj.tags.get("network", "")
            if obj.id in include_rel_ids:
                pass
            elif city_id == "shanghai":
                if rt not in ("subway", "light_rail", "monorail"):
                    continue
                if net.strip() != cfg.get("network_match", "上海地铁"):
                    continue
            else:
                if rt not in ("subway", "light_rail", "monorail", "tram"):
                    continue
                is_bj = any(k in (name + " " + net) for k in cfg["keywords"])
                if rt == "monorail" and "S1" in name:
                    is_bj = True
                if not is_bj:
                    continue
            stop_ids = [m.ref for m in obj.members if m.type == "n" and "stop" in m.role]
            way_ids = [m.ref for m in obj.members if m.type == "w" and m.role == ""]
            if len(stop_ids) < 2:
                continue
            needed_node_ids.update(stop_ids)
            needed_way_ids.update(way_ids)
            raw_rels.append({
                "id": obj.id,
                "route": rt,
                "raw_name": name,
                "ref": obj.tags.get("ref", ""),
                "colour": obj.tags.get("colour", ""),
                "stop_ids": stop_ids,
                "way_ids": way_ids,
            })

    # Pass B: extract real curved track geometry for needed_way_ids (fast: only railway ways)
    way_coords = {}  # wid -> [(lon, lat), ...]
    if needed_way_ids:
        for obj in (
            osmium.FileProcessor(str(city_pbf))
            .with_locations("flex_mem")
            .with_filter(osmium.filter.KeyFilter("railway"))
        ):
            if obj.is_way() and obj.id in needed_way_ids:
                pts = []
                for nd in obj.nodes:
                    if nd.location.valid():
                        lon, lat = nd.location.lon, nd.location.lat
                        if osm_lon0 <= lon <= osm_lon1 and osm_lat0 <= lat <= osm_lat1:
                            pts.append((lon, lat))
                if len(pts) >= 2:
                    way_coords[obj.id] = rdp_simplify(pts, eps_deg=0.000045)

    gc.enable()
    print(f"    Scanned PBF in {time.time()-t0:.1f}s: {len(raw_rels)} routes, {len(way_coords)} real track ways, {len(entrance_nodes)} entrances", flush=True)

    # Filter out any out-of-city relation by verifying stops fall inside city bbox
    city_rels = []
    for rel in raw_rels:
        coords = [station_nodes[nid] for nid in rel["stop_ids"] if nid in station_nodes]
        if len(coords) < 2:
            continue
        in_city = sum(1 for lon, lat, _ in coords if osm_lon0 <= lon <= osm_lon1 and osm_lat0 <= lat <= osm_lat1)
        if in_city < len(coords) * 0.8:
            continue
        city_rels.append(rel)

    # Group stops by canonical station name (merging platforms of same name)
    name_to_platforms = defaultdict(list)  # canon_name -> [(line_name, lon, lat, nid)]
    closed_platforms = defaultdict(list)   # canon_name -> [(lon, lat)] for non-operational stations
    lines_dict = {}  # line_name -> {color, dirs: [list of (canon_name, lon, lat)]}

    for rel in city_rels:
        lname = clean_line_name(rel["raw_name"], rel["ref"], city_id)
        color = rel["colour"] or line_colors.get(lname, "#38bdf8")
        if lname not in lines_dict:
            lines_dict[lname] = {"name": lname, "color": color, "dirs": [], "way_ids": []}
        # Retain BOTH directions' real track ways so dual-track parallel rails render faithfully at high zoom
        lines_dict[lname]["way_ids"].extend(rel["way_ids"])
        seq = []
        for nid in rel["stop_ids"]:
            if nid not in station_nodes:
                continue
            lon, lat, sname = station_nodes[nid]
            if not sname:
                continue
            cname = normalize_station_name(sname, cfg)
            if cname in closed_station_names:
                closed_platforms[cname].append((lon, lat))
                continue
            if seq and seq[-1][0] == cname:
                continue  # dedup consecutive identical stop
            seq.append((cname, lon, lat))
            name_to_platforms[cname].append((lname, lon, lat, nid))
        if len(seq) >= 2:
            lines_dict[lname]["dirs"].append(seq)

    # Repair stop order wherever the relation listing is geometrically scrambled.
    for info in lines_dict.values():
        info["dirs"] = [reorder_linear_seq(s) for s in info["dirs"]]

    stations = []
    name_to_sid = {}
    all_names = sorted(set(name_to_platforms.keys()) | set(closed_platforms.keys()))
    for cname in all_names:
        sid = len(stations)
        name_to_sid[cname] = sid
        if cname in closed_station_names:
            pts = closed_platforms[cname]
            avg_lon = float(np.mean([p[0] for p in pts]))
            avg_lat = float(np.mean([p[1] for p in pts]))
            gcj_lon, gcj_lat = wgs84_to_gcj02(avg_lon, avg_lat)
            stations.append({
                "id": sid,
                "name": cname,
                "wgs": [round(avg_lon, 6), round(avg_lat, 6)],
                "gcj": [round(gcj_lon, 6), round(gcj_lat, 6)],
                "lines": [],
                "line_centroids": {},
                "entrances": [],
                "closed": True,
            })
            continue
        plats = name_to_platforms[cname]
        avg_lon = float(np.mean([p[1] for p in plats]))
        avg_lat = float(np.mean([p[2] for p in plats]))
        line_coords = {}
        for lname, lon, lat, _ in plats:
            line_coords.setdefault(lname, []).append((lon, lat))
        line_centroids = {
            ln: (float(np.mean([c[0] for c in cs])), float(np.mean([c[1] for c in cs])))
            for ln, cs in line_coords.items()
        }
        gcj_lon, gcj_lat = wgs84_to_gcj02(avg_lon, avg_lat)
        stations.append({
            "id": sid,
            "name": cname,
            "wgs": [round(avg_lon, 6), round(avg_lat, 6)],
            "gcj": [round(gcj_lon, 6), round(gcj_lat, 6)],
            "lines": sorted(line_centroids.keys()),
            "line_centroids": line_centroids,
            "entrances": [],
        })

    # Attach real subway_entrances to nearest station (within 480m) and keep clean labeled list for web map
    st_xy = np.array([[s["wgs"][0] * cos_lat * 111320, s["wgs"][1] * 111320] for s in stations])
    st_tree = cKDTree(st_xy)
    attached_entrances = 0
    real_entrances_out = []  # [gcj_lon, gcj_lat, label, sid]
    for nid, lon, lat, ename, eref in entrance_nodes:
        xy = [lon * cos_lat * 111320, lat * 111320]
        dist_m, sid = st_tree.query(xy)
        if dist_m <= 480.0:
            sid_i = int(sid)
            if stations[sid_i].get("closed"):
                continue
            stations[sid_i]["entrances"].append([round(lon, 6), round(lat, 6)])
            glon, glat = wgs84_to_gcj02(lon, lat)
            lbl = clean_entrance_label(eref, ename)
            real_entrances_out.append([round(glon, 5), round(glat, 5), lbl, sid_i])
            attached_entrances += 1

    # Fallback: stations without OSM subway_entrance get their station centroid
    fallback_count = 0
    for s in stations:
        if not s["entrances"] and not s.get("closed"):
            s["entrances"].append(s["wgs"])
            fallback_count += 1

    n_closed = sum(1 for s in stations if s.get("closed"))
    print(f"    Unified stations: {len(stations) - n_closed} open (+{n_closed} closed) across {len(lines_dict)} lines")
    print(f"    Attached real entrances: {attached_entrances} (fallback centroids: {fallback_count})")

    line_polylines = []
    directed_edges = {}  # (sid_u, sid_v, lname) -> sec

    for lname, info in sorted(lines_dict.items()):
        cruise_kmh, dwell_sec, headway_wait = speed_profile.get(lname, default_speed)
        best_dir = max(info["dirs"], key=len)
        poly_gcj = []
        for cname, lon, lat in best_dir:
            glon, glat = wgs84_to_gcj02(lon, lat)
            poly_gcj.append([round(glon, 5), round(glat, 5)])
        line_stop_ids = [name_to_sid[c[0]] for c in best_dir]
        # Collect stops across ALL directions/branches for track endpoint snapping
        all_line_stop_ids = list(dict.fromkeys(
            name_to_sid[c[0]] for seq in info["dirs"] for c in seq
        ))
        line_stop_xy = np.array([[stations[sid]["wgs"][0] * cos_lat * 111320,
                                  stations[sid]["wgs"][1] * 111320] for sid in all_line_stop_ids])
        line_stop_tree = cKDTree(line_stop_xy)
        tracks_gcj = []
        seen_wids = set()
        for wid in info["way_ids"]:
            if wid in seen_wids or wid not in way_coords:
                continue
            seen_wids.add(wid)
            pts = way_coords[wid]
            seg_gcj = []
            for plon, plat in pts:
                glon, glat = wgs84_to_gcj02(plon, plat)
                seg_gcj.append([round(glon, 5), round(glat, 5)])
            _, idx0 = line_stop_tree.query([pts[0][0] * cos_lat * 111320, pts[0][1] * 111320])
            _, idx1 = line_stop_tree.query([pts[-1][0] * cos_lat * 111320, pts[-1][1] * 111320])
            tracks_gcj.append({
                "s": [int(all_line_stop_ids[int(idx0)]), int(all_line_stop_ids[int(idx1)])],
                "c": seg_gcj,
            })

        line_polylines.append({
            "name": lname,
            "color": info["color"],
            "stops": line_stop_ids,
            "coords_gcj": poly_gcj,
            "tracks": tracks_gcj,
        })

        for seq in info["dirs"]:
            for i in range(len(seq) - 1):
                c1, lon1, lat1 = seq[i]
                c2, lon2, lat2 = seq[i + 1]
                u, v = name_to_sid[c1], name_to_sid[c2]
                if u == v:
                    continue
                dist_m = haversine_m(lon1, lat1, lon2, lat2)
                track_m = dist_m * 1.08
                v_mps = cruise_kmh / 3.6
                run_sec = track_m / v_mps + 22.0 + dwell_sec
                run_sec = max(75.0, run_sec)
                key = (u, v, lname)
                if key not in directed_edges or run_sec < directed_edges[key]:
                    directed_edges[key] = run_sec

    # Compute transfer penalties between lines at transfer stations
    transfer_edges = []  # (sid, line_a, line_b, sec)
    for s in stations:
        lns = s["lines"]
        if len(lns) < 2:
            continue
        lc = s["line_centroids"]
        for i in range(len(lns)):
            for j in range(i + 1, len(lns)):
                la, lb = lns[i], lns[j]
                pdist = haversine_m(lc[la][0], lc[la][1], lc[lb][0], lc[lb][1])
                _, _, wait_b = speed_profile.get(lb, default_speed)
                _, _, wait_a = speed_profile.get(la, default_speed)
                walk_s = max(90.0, (pdist * 1.35) / 1.10 + 75.0)
                walk_s = min(walk_s, 420.0)
                t_ab = round(walk_s + wait_b, 1)
                t_ba = round(walk_s + wait_a, 1)
                transfer_edges.append((s["id"], la, lb, t_ab))
                transfer_edges.append((s["id"], lb, la, t_ba))

    # Strip internal line_centroids before JSON serialization, and build per-direction stop_dots + per-line platform_labels
    line_names = sorted(lines_dict.keys())
    line_name_to_idx = {n: i for i, n in enumerate(line_names)}
    stop_dots = []        # [gcj_lon, gcj_lat, sid, line_idx]
    platform_labels = []  # [gcj_lon, gcj_lat, sid, line_idx]

    for cname, plats in name_to_platforms.items():
        sid = name_to_sid[cname]
        if stations[sid].get("closed"):
            continue
        by_line = defaultdict(list)
        for lname, lon, lat, _nid in plats:
            by_line[lname].append((lon, lat))
        for lname, coords_list in by_line.items():
            lidx = line_name_to_idx[lname]
            kept = []
            for lon, lat in coords_list:
                if any(haversine_m(lon, lat, klon, klat) < 4.0 for klon, klat in kept):
                    continue
                kept.append((lon, lat))
                glon, glat = wgs84_to_gcj02(lon, lat)
                stop_dots.append([round(glon, 5), round(glat, 5), sid, lidx])
            mlon = float(np.mean([c[0] for c in coords_list]))
            mlat = float(np.mean([c[1] for c in coords_list]))
            mglon, mglat = wgs84_to_gcj02(mlon, mlat)
            platform_labels.append([round(mglon, 5), round(mglat, 5), sid, lidx])

    for s in stations:
        s.pop("line_centroids", None)

    return stations, line_polylines, directed_edges, transfer_edges, real_entrances_out, stop_dots, platform_labels


def load_or_extract_walking_graph(cfg: dict):
    cache_dir = cfg["cache_dir"]
    cache_dir.mkdir(parents=True, exist_ok=True)
    cache_npz = cache_dir / cfg["walk_cache_name"]
    osm_lon0, osm_lon1, osm_lat0, osm_lat1 = cfg["osm_bbox"]
    if cache_npz.exists():
        t0 = time.time()
        z = np.load(cache_npz)
        print(f"[2/4] Loaded cached walking graph in {time.time()-t0:.1f}s: {len(z['lons']):,} nodes, {len(z['u']):,} edges", flush=True)
        return z["lons"], z["lats"], z["u"], z["v"], z["w"]

    print(f"[2/4] Extracting {cfg['city_name']} walking network from pruned PBF (will cache to {cfg['walk_cache_name']})...", flush=True)
    city_pbf = ensure_city_pbf(cfg)
    t0 = time.time()
    gc.disable()

    node_coords = {}  # osm_nid -> (lon, lat)
    edges_u = []
    edges_v = []
    edges_w = []

    for obj in (
        osmium.FileProcessor(str(city_pbf))
        .with_locations("flex_mem")
        .with_filter(osmium.filter.KeyFilter("highway"))
    ):
        if not obj.is_way():
            continue
        hw = obj.tags.get("highway", "")
        if hw not in WALKABLE_HIGHWAYS:
            continue
        if obj.tags.get("foot") in ("no", "private"):
            continue
        if obj.tags.get("motorroad") == "yes" and obj.tags.get("foot") != "yes":
            continue
        if obj.tags.get("access") == "private" and obj.tags.get("foot") != "yes":
            continue

        nodes = obj.nodes
        if len(nodes) < 2:
            continue
        try:
            n0 = nodes[0]
            if not n0.location.valid():
                continue
            lon0, lat0 = n0.location.lon, n0.location.lat
            if not (osm_lon0 <= lon0 <= osm_lon1 and osm_lat0 <= lat0 <= osm_lat1):
                continue
        except osmium.InvalidLocationError:
            continue

        speed = STEPS_SPEED_MPS if hw == "steps" else WALK_SPEED_MPS
        prev_idx = -1
        prev_lon = prev_lat = 0.0
        for nd in nodes:
            if not nd.location.valid():
                prev_idx = -1
                continue
            lon, lat = nd.location.lon, nd.location.lat
            if not (osm_lon0 <= lon <= osm_lon1 and osm_lat0 <= lat <= osm_lat1):
                prev_idx = -1
                continue
            nid = nd.ref
            idx = node_coords.get(nid)
            if idx is None:
                idx = len(node_coords)
                node_coords[nid] = (idx, lon, lat)
            else:
                idx = idx[0]
            if prev_idx >= 0 and prev_idx != idx:
                d = haversine_m(prev_lon, prev_lat, lon, lat)
                if d < 5000.0:
                    edges_u.append(prev_idx)
                    edges_v.append(idx)
                    edges_w.append(d / speed)
            prev_idx = idx
            prev_lon, prev_lat = lon, lat

    gc.enable()
    n_nodes = len(node_coords)
    lons = np.empty(n_nodes, dtype=np.float32)
    lats = np.empty(n_nodes, dtype=np.float32)
    for idx, lon, lat in node_coords.values():
        lons[idx] = lon
        lats[idx] = lat
    del node_coords

    u_arr = np.array(edges_u, dtype=np.int32)
    v_arr = np.array(edges_v, dtype=np.int32)
    w_arr = np.array(edges_w, dtype=np.float32)
    del edges_u, edges_v, edges_w

    np.savez_compressed(cache_npz, lons=lons, lats=lats, u=u_arr, v=v_arr, w=w_arr)
    print(f"    Extracted & cached walking graph in {time.time()-t0:.1f}s: {n_nodes:,} nodes, {len(u_arr):,} segments", flush=True)
    return lons, lats, u_arr, v_arr, w_arr


def densify_graph(lons, lats, u, v, w, step_sec=7.5):
    """Subdivide long OSM segments (p90 = 93 m, p99 = 319 m!) into ~10 m hops so that
    nearest-node snapping of raster cells is accurate to a few metres along the road.
    Without this, cells between far-apart nodes snap to the wrong node -> holes & fragments."""
    n0 = len(lons)
    cnt = np.ceil(w / step_sec).astype(np.int64) - 1
    cnt[cnt < 0] = 0
    mask = cnt > 0
    e_idx = np.flatnonzero(mask)
    c = cnt[e_idx]
    total_new = int(c.sum())
    if total_new == 0:
        return lons, lats, u, v, w
    # per-new-node: owning edge, position k within edge
    owner = np.repeat(np.arange(len(e_idx)), c)
    start = np.cumsum(c) - c
    k = np.arange(total_new) - np.repeat(start, c)
    eu = u[e_idx][owner]
    ev = v[e_idx][owner]
    ew = w[e_idx][owner]
    cc = c[owner]
    t = (k + 1).astype(np.float64) / (cc + 1)
    new_lon = (lons[eu].astype(np.float64) + (lons[ev].astype(np.float64) - lons[eu]) * t).astype(np.float32)
    new_lat = (lats[eu].astype(np.float64) + (lats[ev].astype(np.float64) - lats[eu]) * t).astype(np.float32)
    gid = n0 + np.arange(total_new, dtype=np.int64)
    sub_w = (ew / (cc + 1)).astype(np.float32)
    # chain edges: prev -> gid ; prev = u for k==0 else gid-1
    prev = np.where(k == 0, eu, gid - 1)
    last = (k == cc - 1)
    e1_u, e1_v = prev, gid
    e2_u, e2_v = gid[last], ev[last]
    keep = ~mask
    new_u = np.concatenate([u[keep], e1_u, e2_u]).astype(np.int32)
    new_v = np.concatenate([v[keep], e1_v, e2_v]).astype(np.int32)
    new_w = np.concatenate([w[keep], sub_w, sub_w[last]]).astype(np.float32)
    return (np.concatenate([lons, new_lon]), np.concatenate([lats, new_lat]), new_u, new_v, new_w)


def fill_small_holes(patch_2d: np.ndarray, cell_m: float, max_hole_px: int = 200) -> np.ndarray:
    """Fill small interior enclosed holes (compound courtyards missing OSM paths) without outward dilation."""
    valid = patch_2d < 255
    if not np.any(valid):
        return patch_2d
    holes = binary_fill_holes(valid) & (~valid)
    if not np.any(holes):
        return patch_2d
    lbl, n_comp = label(holes)
    counts = np.bincount(lbl.ravel())
    keep_comp = np.zeros(n_comp + 1, dtype=bool)
    keep_comp[1:] = counts[1:] <= max_hole_px
    fill_mask = keep_comp[lbl]
    if not np.any(fill_mask):
        return patch_2d
    dist_px, (iy, ix) = distance_transform_edt(~valid, return_indices=True)
    nearest_q = patch_2d[iy, ix].astype(np.float32)
    extra_sec = dist_px.astype(np.float32) * np.float32(cell_m * OFFROAD_DETOUR / WALK_SPEED_MPS)
    extra_q = np.round((extra_sec / 60.0) / PATCH_STEP_MIN)
    filled_q = np.clip(nearest_q + extra_q, 0.0, 240.0).astype(np.uint8)
    out = patch_2d.copy()
    out[fill_mask] = filled_q[fill_mask]
    return out


def build_walking_graph_and_walkshed(stations: list[dict], cfg: dict):
    lons, lats, u_arr, v_arr, w_arr = load_or_extract_walking_graph(cfg)
    t_d = time.time()
    n_before = len(lons)
    lons, lats, u_arr, v_arr, w_arr = densify_graph(lons, lats, u_arr, v_arr, w_arr)
    print(f"    Densified walking graph to ~10 m hops: {n_before:,} -> {len(lons):,} nodes, {len(u_arr):,} segments ({time.time()-t_d:.1f}s)", flush=True)
    n_nodes = len(lons)

    row = np.concatenate([u_arr, v_arr])
    col = np.concatenate([v_arr, u_arr])
    dat = np.concatenate([w_arr, w_arr])
    csr_full = csr_matrix((dat, (row, col)), shape=(n_nodes, n_nodes))
    del row, col, dat

    n_comp, labels = connected_components(csr_full, directed=False)
    comp_sizes = np.bincount(labels)
    giant_id = int(np.argmax(comp_sizes))
    keep_mask = labels == giant_id
    keep_idx = np.flatnonzero(keep_mask)
    print(f"    Pruned {n_comp:,} components -> giant component {len(keep_idx):,} / {n_nodes:,} nodes ({100*len(keep_idx)/n_nodes:.1f}%)", flush=True)

    lons = lons[keep_idx]
    lats = lats[keep_idx]
    csr = csr_full[keep_idx][:, keep_idx].tocsr()
    del csr_full, labels, keep_mask, keep_idx
    n_nodes = len(lons)

    # Build KDTree of walking nodes
    cos_lat = cfg["patch_cos_lat"]
    node_xy = np.column_stack((lons * cos_lat * 111320.0, lats * 111320.0))
    walk_tree = cKDTree(node_xy)

    print("[3/4] Running C++ SciPy Dijkstra for 30-min (31.25m) per-station walk patches & ring stats...", flush=True)
    t1 = time.time()

    # Snap every station's entrances to walking nodes once
    st_seeds = []  # list of [(node_idx, snap_sec)] per station
    for s in stations:
        seeds = {}
        for elon, elat in s["entrances"]:
            ex = elon * cos_lat * 111320.0
            ey = elat * 111320.0
            dists, idxs = walk_tree.query([ex, ey], k=6)
            for dm, nidx in zip(dists, idxs):
                if dm <= 180.0:
                    st_t = float(dm) / WALK_SPEED_MPS
                    ni = int(nidx)
                    if ni not in seeds or st_t < seeds[ni]:
                        seeds[ni] = st_t
        st_seeds.append(list(seeds.items()))

    INF = 1e9
    d0 = np.full(n_nodes, INF, dtype=np.float32)

    all_lines = sorted({ln for s in stations for ln in s["lines"]})
    line_to_bit = {ln: (1 << i) for i, ln in enumerate(all_lines)}
    st_line_mask = np.zeros(len(stations), dtype=np.uint32)
    for s in stations:
        m = 0
        for ln in s["lines"]:
            m |= line_to_bit[ln]
        st_line_mask[s["id"]] = m
    line_mask_10m = np.zeros(n_nodes, dtype=np.uint32)

    # Local metric offsets of 200x200 pixel centers covering [-3125m, +3125m]
    cell_m = (2.0 * PATCH_HALF_M) / PATCH_SIZE  # 31.25 m
    offs_x = np.linspace(-PATCH_HALF_M + cell_m * 0.5, PATCH_HALF_M - cell_m * 0.5, PATCH_SIZE, dtype=np.float32)
    offs_y = np.linspace(PATCH_HALF_M - cell_m * 0.5, -PATCH_HALF_M + cell_m * 0.5, PATCH_SIZE, dtype=np.float32)
    ox_grid, oy_grid = np.meshgrid(offs_x, offs_y)
    ox_flat = ox_grid.ravel()
    oy_flat = oy_grid.ravel()

    patches = np.full((len(stations), PATCH_SIZE, PATCH_SIZE), 255, dtype=np.uint8)
    MAX_WALK_SEC = 1920.0  # 32 min drive of Dijkstra -> keep a margin so every <=30 min cell is evaluated

    for sid, seeds in enumerate(st_seeds):
        if not seeds:
            continue
        seed_nodes = [x[0] for x in seeds]
        dist = sp_dijkstra(csr, directed=False, indices=seed_nodes, min_only=True, limit=MAX_WALK_SEC)
        min_snap = min(x[1] for x in seeds)
        reached = np.flatnonzero(dist < MAX_WALK_SEC)
        if len(reached) == 0:
            continue
        dt = dist[reached].astype(np.float32) + np.float32(min_snap)

        within10 = reached[dt <= 600.0]
        if len(within10) > 0:
            line_mask_10m[within10] |= st_line_mask[sid]
        better0 = dt < d0[reached]
        if np.any(better0):
            d0[reached[better0]] = dt[better0]

        slon, slat = stations[sid]["wgs"]
        sx = slon * cos_lat * 111320.0
        sy = slat * 111320.0
        pxy = np.column_stack((sx + ox_flat, sy + oy_flat))
        p_dists, p_idxs = walk_tree.query(pxy, workers=-1)
        p_sec = (dist[p_idxs].astype(np.float32)
                 + (p_dists.astype(np.float32) * np.float32(OFFROAD_DETOUR / WALK_SPEED_MPS))
                 + np.float32(min_snap))
        valid = (p_dists <= PATCH_MAX_SNAP_M) & (dist[p_idxs] < MAX_WALK_SEC) & (p_sec <= 1800.0)
        q = np.round((p_sec / 60.0) / PATCH_STEP_MIN)
        patch_u8 = np.where(valid & (q <= 240.0), np.clip(q, 0, 240), 255).astype(np.uint8)
        patches[sid] = fill_small_holes(patch_u8.reshape(PATCH_SIZE, PATCH_SIZE), cell_m)

    lines_cnt_node = np.zeros(n_nodes, dtype=np.uint8)
    tmp = line_mask_10m.copy()
    while np.any(tmp):
        lines_cnt_node += (tmp & 1).astype(np.uint8)
        tmp >>= 1
    print(f"    {len(stations)} station patches ({PATCH_SIZE}x{PATCH_SIZE} @ {cell_m:.2f}m) done in {time.time()-t1:.1f}s (max lines in 10m: {int(lines_cnt_node.max())})", flush=True)

    # Ring-road coverage statistics on a 640x560 reference grid
    print("[4/4] Computing ring-road 10-min coverage statistics...", flush=True)
    t3 = time.time()
    grid_lon0, grid_lon1, grid_lat0, grid_lat1 = cfg["grid_bbox"]
    center_lon, center_lat = cfg["center_wgs"]
    stat_w, stat_h = 640, 560
    glons = np.linspace(grid_lon0, grid_lon1, stat_w, dtype=np.float32)
    glats = np.linspace(grid_lat1, grid_lat0, stat_h, dtype=np.float32)
    gx, gy = np.meshgrid(glons, glats)
    grid_xy = np.column_stack((gx.ravel() * cos_lat * 111320.0, gy.ravel() * 111320.0))

    dists_g, idxs_g = walk_tree.query(grid_xy, workers=-1)
    snap_sec = dists_g * OFFROAD_DETOUR / WALK_SPEED_MPS
    valid_road = dists_g <= PATCH_MAX_SNAP_M
    g_d0 = np.where(valid_road & (d0[idxs_g] < INF), d0[idxs_g] + snap_sec, INF)
    g_lcnt = np.where(g_d0 <= 600.0, lines_cnt_node[idxs_g], 0).astype(np.uint8)
    g_lcnt = np.where((g_d0 <= 600.0) & (g_lcnt == 0), 1, g_lcnt).astype(np.uint8)

    st_cent_xy = np.array([[s["wgs"][0] * cos_lat * 111320.0, s["wgs"][1] * 111320.0] for s in stations])
    st_cent_tree = cKDTree(st_cent_xy)
    euclid_d, _ = st_cent_tree.query(grid_xy, workers=-1)

    ctr_x = center_lon * cos_lat * 111320.0
    ctr_y = center_lat * 111320.0
    dist_ctr_km = np.hypot(grid_xy[:, 0] - ctr_x, grid_xy[:, 1] - ctr_y) / 1000.0

    dx_km = (grid_lon1 - grid_lon0) / (stat_w - 1) * cos_lat * 111.32
    dy_km = (grid_lat1 - grid_lat0) / (stat_h - 1) * 111.32
    cell_km2 = dx_km * dy_km

    ring_stats = []
    for label_r, rad_km in cfg["ring_bounds_km"]:
        mask = dist_ctr_km <= rad_km
        total = int(mask.sum())
        real_5m = int((mask & (g_d0 <= 300.0)).sum())
        real_10m = int((mask & (g_d0 <= 600.0)).sum())
        real_15m = int((mask & (g_d0 <= 900.0)).sum())
        naive_800 = int((mask & (euclid_d <= 800.0)).sum())
        multi_2plus = int((mask & (g_lcnt >= 2)).sum())
        false_metro = int((mask & (euclid_d <= 800.0) & (g_d0 > 600.0)).sum())
        ring_stats.append({
            "ring": label_r,
            "radius_km": rad_km,
            "area_km2": round(total * cell_km2, 1),
            "real_5m_pct": round(100.0 * real_5m / total, 1),
            "real_10m_pct": round(100.0 * real_10m / total, 1),
            "real_15m_pct": round(100.0 * real_15m / total, 1),
            "naive_800m_pct": round(100.0 * naive_800 / total, 1),
            "multi_line_10m_pct": round(100.0 * multi_2plus / total, 1),
            "illusion_gap_pct": round(100.0 * false_metro / max(1, naive_800), 1),
            "real_10m_km2": round(real_10m * cell_km2, 1),
        })

    print(f"    Stats computed in {time.time()-t3:.1f}s")
    for rs in ring_stats:
        print(
            f"    {rs['ring']}: real 10m = {rs['real_10m_pct']:5.1f}% ({rs['real_10m_km2']:5.1f} km2) | "
            f"naive 800m circle = {rs['naive_800m_pct']:5.1f}% | "
            f"false-metro illusion = {rs['illusion_gap_pct']:4.1f}% | "
            f"2+ lines in 10m = {rs['multi_line_10m_pct']:4.1f}%"
        )

    if cfg.get("mask_water"):
        patches, n_masked = mask_patches_with_water(patches, stations, cfg)
        print(f"    Masked {n_masked:,} water pixels across patches", flush=True)

    return patches, ring_stats


def ensure_city_water_geojson(cfg: dict) -> Path:
    """Extract >=0.05 km2 water polygons inside city osm_bbox from PBF using C++ area/key filters."""
    cache_dir = cfg["cache_dir"]
    cache_dir.mkdir(parents=True, exist_ok=True)
    geojson_path = cache_dir / f"{cfg['city_id']}_water.geojson"
    if geojson_path.exists():
        return geojson_path

    from shapely import make_valid, wkb as shp_wkb
    from shapely.geometry import box, mapping
    from shapely.ops import unary_union

    osm_lon0, osm_lon1, osm_lat0, osm_lat1 = cfg["osm_bbox"]
    pad = 0.15
    lon0, lon1 = osm_lon0 - pad, osm_lon1 + pad
    lat0, lat1 = osm_lat0 - pad, osm_lat1 + pad

    print(f"[water 1/2] Extracting >=0.05 km2 water polygons for {cfg['city_name']} from {PBF.name}...", flush=True)
    t1 = time.time()
    wkbfab = osmium.geom.WKBFactory()
    clip_box = box(osm_lon0, osm_lat0, osm_lon1, osm_lat1)
    min_area_deg2 = 4.5e-6
    geoms = []
    n_area = 0
    gc.disable()
    try:
        fp = (
            osmium.FileProcessor(str(PBF))
            .with_areas()
            .with_filter(osmium.filter.EntityFilter(osmium.osm.AREA))
            .with_filter(osmium.filter.KeyFilter("natural", "waterway"))
        )
        for o in fp:
            n_area += 1
            if n_area % 100000 == 0:
                print(f"    scanned {n_area:,} water/natural areas, matched {len(geoms)} ({time.time()-t1:.1f}s)", flush=True)
            tags = o.tags
            if not (tags.get("natural") == "water" or tags.get("waterway") == "riverbank"):
                continue
            try:
                hit_box = False
                for ring in o.outer_rings():
                    for nd in ring:
                        if nd.location.valid() and lon0 <= nd.lon <= lon1 and lat0 <= nd.lat <= lat1:
                            hit_box = True
                            break
                    if hit_box:
                        break
                if not hit_box:
                    continue
                g = shp_wkb.loads(wkbfab.create_multipolygon(o), hex=True)
            except Exception:
                continue
            if g.is_empty:
                continue
            if not g.is_valid:
                g = make_valid(g)
            if g.area < min_area_deg2:
                continue
            wmin, smin, wmax, smax = g.bounds
            if wmax < osm_lon0 or wmin > osm_lon1 or smax < osm_lat0 or smin > osm_lat1:
                continue
            clipped = g.intersection(clip_box)
            if not clipped.is_empty and clipped.area >= min_area_deg2 * 0.5:
                geoms.append(clipped)
    finally:
        gc.enable()

    feats = []
    if geoms:
        merged = unary_union(geoms)
        if not merged.is_valid:
            merged = make_valid(merged)
        merged = merged.simplify(0.00008, preserve_topology=True)
        feats.append({"type": "Feature", "properties": {"city": cfg["city_id"]}, "geometry": mapping(merged)})
    geojson_path.write_text(
        json.dumps({"type": "FeatureCollection", "features": feats}, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"    Extracted {len(geoms)} water polygons -> {geojson_path.name} ({geojson_path.stat().st_size / 1024:.1f} KB) in {time.time()-t1:.1f}s", flush=True)
    return geojson_path


def mask_patches_with_water(patches: np.ndarray, stations: list[dict], cfg: dict) -> tuple[np.ndarray, int]:
    """Set walk-patch pixels falling inside major water bodies (e.g. Huangpu River) to 255 (unreachable)."""
    from shapely import contains_xy, prepare
    from shapely.geometry import box, shape

    gj_path = ensure_city_water_geojson(cfg)
    gj = json.loads(gj_path.read_text(encoding="utf-8"))
    if not gj.get("features"):
        return patches, 0
    water_geom = shape(gj["features"][0]["geometry"])
    if water_geom.is_empty:
        return patches, 0
    prepare(water_geom)

    cos_lat = cfg["patch_cos_lat"]
    cell_m = (2.0 * PATCH_HALF_M) / PATCH_SIZE
    offs_x = np.linspace(-PATCH_HALF_M + cell_m * 0.5, PATCH_HALF_M - cell_m * 0.5, PATCH_SIZE, dtype=np.float64)
    offs_y = np.linspace(PATCH_HALF_M - cell_m * 0.5, -PATCH_HALF_M + cell_m * 0.5, PATCH_SIZE, dtype=np.float64)
    dlon_offs = offs_x / (cos_lat * 111320.0)
    dlat_offs = offs_y / 111320.0
    dx_grid, dy_grid = np.meshgrid(dlon_offs, dlat_offs)

    out = patches.copy()
    total_masked = 0
    st_hit = 0
    for sid, s in enumerate(stations):
        slon, slat = s["wgs"]
        pbox = box(slon + float(dlon_offs[0]), slat + float(dlat_offs[-1]), slon + float(dlon_offs[-1]), slat + float(dlat_offs[0]))
        if not water_geom.intersects(pbox):
            continue
        plons = slon + dx_grid
        plats = slat + dy_grid
        in_water = contains_xy(water_geom, plons, plats)
        hit = in_water & (out[sid] < 255)
        n_hit = int(hit.sum())
        if n_hit > 0:
            out[sid][hit] = 255
            total_masked += n_hit
            st_hit += 1

    print(f"    Water masking hit {st_hit}/{len(stations)} station patches, carved {total_masked:,} water pixels", flush=True)
    return out, total_masked


def run_mask_water(cfg: dict):
    out_dir = cfg["out_dir"]
    json_path = out_dir / "metro_graph.json"
    patch_gz_path = out_dir / "station_patches.bin.gz"
    g = json.loads(json_path.read_text(encoding="utf-8"))
    raw = gzip.decompress(patch_gz_path.read_bytes())
    ps = int(g["patch"]["size"])
    patches = np.frombuffer(raw, dtype=np.uint8).reshape((len(g["stations"]), ps, ps)).copy()

    patches, total_masked = mask_patches_with_water(patches, g["stations"], cfg)
    raw_bytes = patches.tobytes()
    gz_bytes = gzip.compress(raw_bytes, compresslevel=6)
    patch_gz_path.write_bytes(gz_bytes)

    # Verify sample point on Huangpu River midpoint between The Bund and Lujiazui (121.4955, 31.2395)
    cos_lat = cfg["patch_cos_lat"]
    test_lon, test_lat = 121.4955, 31.2395
    cell_m = (2.0 * PATCH_HALF_M) / PATCH_SIZE
    half = ps // 2
    vals = []
    for sid, s in enumerate(g["stations"]):
        ii = round((test_lon - s["wgs"][0]) * cos_lat * 111320.0 / cell_m + half - 0.5)
        jj = round(half - 0.5 - (test_lat - s["wgs"][1]) * 111320.0 / cell_m)
        if 0 <= ii < ps and 0 <= jj < ps:
            vals.append((s["name"], int(patches[sid, jj, ii])))

    print(f"\nExported (--mask-water): carved {total_masked:,} pixels -> {patch_gz_path} ({len(gz_bytes) / 1024:.1f} KB)")
    print(f"    Bund-Lujiazui river check (121.4955, 31.2395): {vals}")


def export_web_data(stations, line_polylines, directed_edges, transfer_edges, real_entrances_out, stop_dots, platform_labels, patches, ring_stats, cfg: dict):
    out_dir = cfg["out_dir"]
    cache_dir = cfg["cache_dir"]
    out_dir.mkdir(parents=True, exist_ok=True)
    cache_dir.mkdir(parents=True, exist_ok=True)

    edges_list = [
        [u, v, lname, round(sec, 1)]
        for (u, v, lname), sec in sorted(directed_edges.items())
    ]
    transfers_list = [
        [sid, la, lb, round(sec, 1)]
        for (sid, la, lb, sec) in transfer_edges
    ]

    landmarks = []
    if cfg["city_id"] == "beijing":
        manifest_path = ROOT / "web" / "data" / "beijing" / "manifest.json"
        if manifest_path.exists():
            m = json.loads(manifest_path.read_text(encoding="utf-8"))
            for o in m.get("origins", []):
                glon, glat = wgs84_to_gcj02(o["wgs"][0], o["wgs"][1])
                landmarks.append({
                    "id": o["id"],
                    "name": o["name"],
                    "group": o["group"],
                    "wgs": o["wgs"],
                    "gcj": [round(glon, 6), round(glat, 6)],
                    "has_car_field": True,
                })
    else:
        for lid, lname, grp, wgs_pt in SHANGHAI_LANDMARKS_WGS:
            glon, glat = wgs84_to_gcj02(wgs_pt[0], wgs_pt[1])
            landmarks.append({
                "id": lid,
                "name": lname,
                "group": grp,
                "wgs": [wgs_pt[0], wgs_pt[1]],
                "gcj": [round(glon, 6), round(glat, 6)],
                "has_car_field": False,
            })

    stations_out = []
    for s in stations:
        out = {
            "id": s["id"],
            "name": s["name"],
            "wgs": s["wgs"],
            "gcj": s["gcj"],
            "lines": s["lines"],
            "n_ent": len(s["entrances"]),
        }
        if s.get("closed"):
            out["closed"] = True
        stations_out.append(out)

    grid_lon0, grid_lon1, grid_lat0, grid_lat1 = cfg["grid_bbox"]
    graph_payload = {
        "city": cfg["city_id"],
        "city_name": cfg["city_name"],
        "grid": {
            "w": GRID_W,
            "h": GRID_H,
            "bbox_wgs": [grid_lon0, grid_lat0, grid_lon1, grid_lat1],
        },
        "patch": {
            "size": PATCH_SIZE,
            "half_m": PATCH_HALF_M,
            "step_min": PATCH_STEP_MIN,
            "cos_lat": round(cfg["patch_cos_lat"], 6),
        },
        "params": {
            "walk_speed_kmh": round(WALK_SPEED_MPS * 3.6, 2),
            "boarding_sec": BOARDING_PENALTY_SEC,
            "egress_sec": EGRESS_PENALTY_SEC,
        },
        "ring_stats": ring_stats,
        "lines": line_polylines,
        "stations": stations_out,
        "entrances": real_entrances_out,
        "stop_dots": stop_dots,
        "platform_labels": platform_labels,
        "edges": edges_list,
        "transfers": transfers_list,
        "landmarks": landmarks,
    }

    json_path = out_dir / "metro_graph.json"
    json_path.write_text(json.dumps(graph_payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    patch_gz_path = out_dir / "station_patches.bin.gz"
    raw_bytes = patches.tobytes()
    gz_bytes = gzip.compress(raw_bytes, compresslevel=6)
    patch_gz_path.write_bytes(gz_bytes)

    print("\nExported:")
    print(f"  {json_path} ({json_path.stat().st_size / 1024:.1f} KB)")
    print(f"  {patch_gz_path} ({len(gz_bytes) / 1024:.1f} KB gzipped from {len(raw_bytes) / 1024:.1f} KB raw)")


def gcj02_to_wgs84(glon: float, glat: float) -> tuple[float, float]:
    """Invert GCJ-02 to WGS-84 via 3 fixed-point iterations (< 1 m residual)."""
    x, y = glon, glat
    for _ in range(3):
        gx, gy = wgs84_to_gcj02(x, y)
        x -= gx - glon
        y -= gy - glat
    return x, y


def run_patches_only(cfg: dict):
    out_dir = cfg["out_dir"]
    json_path = out_dir / "metro_graph.json"
    g = json.loads(json_path.read_text(encoding="utf-8"))
    ent_by_sid: dict[int, list[tuple[float, float]]] = defaultdict(list)
    for glon, glat, _ref, sid in g.get("entrances", []):
        ent_by_sid[sid].append(gcj02_to_wgs84(glon, glat))

    stations = []
    for s in g["stations"]:
        sid = s["id"]
        closed = bool(s.get("closed"))
        ents = ent_by_sid.get(sid)
        if not ents:
            ents = [] if closed else [tuple(s["wgs"])]
        stations.append({
            "id": sid,
            "name": s["name"],
            "wgs": s["wgs"],
            "gcj": s["gcj"],
            "lines": s["lines"],
            "closed": closed,
            "entrances": ents,
        })

    patches, ring_stats = build_walking_graph_and_walkshed(stations, cfg)
    g["ring_stats"] = ring_stats
    json_path.write_text(json.dumps(g, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    patch_gz_path = out_dir / "station_patches.bin.gz"
    raw_bytes = patches.tobytes()
    gz_bytes = gzip.compress(raw_bytes, compresslevel=6)
    patch_gz_path.write_bytes(gz_bytes)

    print("\nExported (--patches-only):")
    print(f"  {json_path} ({json_path.stat().st_size / 1024:.1f} KB)")
    print(f"  {patch_gz_path} ({len(gz_bytes) / 1024:.1f} KB gzipped from {len(raw_bytes) / 1024:.1f} KB raw)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Build OSM Metro & Walkshed data for a city")
    parser.add_argument("--city", choices=sorted(CITY_CONFIGS.keys()), default="beijing")
    parser.add_argument("--patches-only", action="store_true")
    parser.add_argument("--mask-water", action="store_true")
    args = parser.parse_args()
    cfg = CITY_CONFIGS[args.city]

    t_all = time.time()
    if args.mask_water:
        run_mask_water(cfg)
    elif args.patches_only:
        run_patches_only(cfg)
    else:
        stations, line_polylines, directed_edges, transfer_edges, real_entrances_out, stop_dots, platform_labels = extract_metro_from_pbf(cfg)
        patches, ring_stats = build_walking_graph_and_walkshed(stations, cfg)
        export_web_data(stations, line_polylines, directed_edges, transfer_edges, real_entrances_out, stop_dots, platform_labels, patches, ring_stats, cfg)
    print(f"\nAll done in {time.time()-t_all:.1f}s.")
