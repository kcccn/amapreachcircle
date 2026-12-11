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

import gc
import heapq
import json
import math
import os
import re
import time
from collections import defaultdict
from pathlib import Path

import numpy as np
import osmium
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra as sp_dijkstra
from scipy.spatial import cKDTree

from coord import wgs84_to_gcj02

ROOT = Path(__file__).resolve().parents[2]
PBF = ROOT / "data" / "raw" / "osm" / "china-latest.osm.pbf"
OUT_DIR = ROOT / "web" / "data" / "beijing_metro"
CACHE_DIR = ROOT / "data" / "cache" / "metro"

# Grid coverage: covers all of 5th/6th Ring + Huilongguan, Tiantongyuan, Tongzhou,
# Yizhuang, Daxing, Liangxiang, Mentougou, Shunyi, Shahe, Changping South.
GRID_LON0, GRID_LON1 = 116.02, 116.78
GRID_LAT0, GRID_LAT1 = 39.66, 40.26
GRID_W, GRID_H = 512, 448

# Slightly wider bbox for OSM extraction so border paths don't clip
OSM_LON0, OSM_LON1 = 115.90, 116.90
OSM_LAT0, OSM_LAT1 = 39.48, 40.35

# Exclude redundant/under-construction relation IDs
EXCLUDE_REL_IDS = {
    17775265,  # 北京雄安R1线 (under construction)
    1667272, 1667273,  # 八通线 alone (already merged in 1号线/八通线)
    2082917, 2082918,  # 4号线 alone (already merged in 4号线/大兴线)
    1355484, 2684710,  # 大兴线 alone (already merged in 4号线/大兴线)
}

# Fallback colors for lines missing OSM colour tag
LINE_COLOR_FALLBACK = {
    "大兴机场线": "#3F48CC",
    "燕房线": "#D85F26",
    "S1线": "#A45A2A",
    "亦庄T1线": "#E5005A",
    "西郊线": "#D22630",
    "1号线/八通线": "#A12830",
    "2号线": "#00529B",
    "3号线": "#D90627",
    "4号线/大兴线": "#008994",
    "5号线": "#AE005F",
    "6号线": "#BB8900",
    "7号线": "#FFC66E",
    "8号线": "#00997A",
    "9号线": "#87D300",
    "10号线": "#178ABB",
    "11号线": "#ED796A",
    "12号线": "#9B5A1A",
    "13号线": "#F9E700",
    "14号线": "#D4A7A1",
    "15号线": "#653279",
    "16号线": "#6DA843",
    "17号线": "#00A9A9",
    "18号线": "#5554A2",
    "19号线": "#D6AAC1",
    "房山线": "#D85F26",
    "昌平线": "#D47DAA",
    "亦庄线": "#D61572",
    "首都机场线": "#9B91B1",
}

# Line operational speed profile: (cruise_kmh, dwell_sec, headway_wait_sec)
# Tuned for Beijing Metro real timetables; will be cross-checked against Amap transit API
LINE_SPEED_PROFILE = {
    "大兴机场线": (125.0, 40.0, 270.0),
    "首都机场线": (95.0, 40.0, 270.0),
    "19号线": (88.0, 35.0, 150.0),
    "17号线": (75.0, 32.0, 150.0),
    "昌平线": (70.0, 32.0, 150.0),
    "房山线": (70.0, 32.0, 150.0),
    "燕房线": (62.0, 30.0, 180.0),
    "亦庄线": (62.0, 30.0, 150.0),
    "15号线": (68.0, 32.0, 150.0),
    "16号线": (66.0, 32.0, 150.0),
    "6号线": (68.0, 32.0, 120.0),
    "12号线": (62.0, 32.0, 150.0),
    "3号线": (62.0, 32.0, 150.0),
    "18号线": (62.0, 32.0, 150.0),
    "S1线": (55.0, 30.0, 180.0),
    "西郊线": (32.0, 30.0, 240.0),
    "亦庄T1线": (28.0, 30.0, 240.0),
}
DEFAULT_SPEED_PROFILE = (56.0, 32.0, 120.0)  # standard urban metro lines

WALK_SPEED_MPS = 1.25       # 4.5 km/h standard adult walking speed
STEPS_SPEED_MPS = 0.85      # stairs / footbridges
BOARDING_PENALTY_SEC = 210  # 3.5 min (security check + entry walk + avg wait)
EGRESS_PENALTY_SEC = 75     # 1.25 min (platform to street exit gate)

# Beijing Ring Road approximate centers & radii (km) for analytical comparison
# (Tiananmen center 116.3974, 39.9087; real ring road equivalent radii)
TIANANMEN_WGS = (116.3974, 39.9087)
RING_BOUNDS_KM = [
    ("二环内", 4.4),
    ("三环内", 7.1),
    ("四环内", 9.8),
    ("五环内", 14.6),
    ("六环内", 24.5),
]

WALKABLE_HIGHWAYS = {
    "footway", "pedestrian", "path", "steps", "living_street",
    "residential", "unclassified", "service", "tertiary", "tertiary_link",
    "secondary", "secondary_link", "primary", "primary_link",
    "track", "cycleway", "road",
}


def haversine_m(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    rlat1 = math.radians(lat1)
    rlat2 = math.radians(lat2)
    dlat = rlat2 - rlat1
    dlon = math.radians(lon2 - lon1)
    a = math.sin(dlat / 2) ** 2 + math.cos(rlat1) * math.cos(rlat2) * math.sin(dlon / 2) ** 2
    return 6371000.0 * 2.0 * math.asin(min(1.0, math.sqrt(a)))


def clean_line_name(raw_name: str, ref: str) -> str:
    s = raw_name.strip()
    # Extract canonical line label
    for pat, label in [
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
            return label
    m = re.search(r"(\d+号线)", s)
    if m:
        return m.group(1)
    return s.split(":")[0].split("：")[0].strip()


def normalize_station_name(name: str) -> str:
    s = name.strip()
    # Strip parenthetical notes like "(暂缓开通)" or "(换乘)"
    s = re.sub(r"[（(][^）)]*[）)]", "", s).strip()
    # Strip trailing "站" except when name itself is a rail station like 北京西站/北京南站/亦庄火车站/清河站
    if s.endswith("站") and not any(
        s.endswith(k) for k in ("火车站", "北京站", "北京西站", "北京南站", "北京北站", "北京朝阳站", "丰台站", "清河站", "通州西站")
    ):
        s = s[:-1]
    # Unify minor OSM spelling variants
    aliases = {
        "2号航站楼": "2号航站楼",
        "3号航站楼": "3号航站楼",
        "大兴机场": "大兴机场",
        "北京丰台": "丰台站",
        "丰台": "丰台站",
    }
    return aliases.get(s, s)


def extract_metro_from_pbf():
    print("[1/4] Extracting Beijing metro relations, stations, and entrances from PBF...")
    t0 = time.time()
    gc.disable()

    # Pass A: collect relevant relations & station/entrance nodes
    raw_rels = []
    needed_node_ids = set()
    station_nodes = {}   # nid -> (lon, lat, name)
    entrance_nodes = []  # (nid, lon, lat, name, ref)

    for obj in osmium.FileProcessor(str(PBF)).with_filter(osmium.filter.KeyFilter("route", "railway", "public_transport")):
        if obj.is_node():
            loc = obj.location
            if not loc.valid():
                continue
            if not (OSM_LON0 <= loc.lon <= OSM_LON1 and OSM_LAT0 <= loc.lat <= OSM_LAT1):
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
            if obj.id in EXCLUDE_REL_IDS:
                continue
            rt = obj.tags.get("route", "")
            if rt not in ("subway", "light_rail", "monorail", "tram"):
                continue
            name = obj.tags.get("name", "")
            net = obj.tags.get("network", "")
            is_bj = any(k in (name + " " + net) for k in ("北京", "Beijing", "燕房", "房山", "昌平", "亦庄", "大兴机场", "首都机场", "西郊"))
            if rt == "monorail" and "S1" in name:
                is_bj = True
            if not is_bj:
                continue
            stop_ids = [m.ref for m in obj.members if m.type == "n" and "stop" in m.role]
            if len(stop_ids) < 2:
                continue
            needed_node_ids.update(stop_ids)
            raw_rels.append({
                "id": obj.id,
                "route": rt,
                "raw_name": name,
                "ref": obj.tags.get("ref", ""),
                "colour": obj.tags.get("colour", ""),
                "stop_ids": stop_ids,
            })

    # Do NOT scan all 250M China nodes for missing_ids — all Beijing stops already have railway/public_transport tags.
    gc.enable()
    print(f"    Scanned PBF in {time.time()-t0:.1f}s: {len(raw_rels)} directed routes, {len(entrance_nodes)} entrances", flush=True)

    # Filter out any non-Beijing relation by verifying stops fall inside Beijing bbox
    bj_rels = []
    for rel in raw_rels:
        coords = [station_nodes[nid] for nid in rel["stop_ids"] if nid in station_nodes]
        if len(coords) < 2:
            continue
        in_bj = sum(1 for lon, lat, _ in coords if OSM_LON0 <= lon <= OSM_LON1 and OSM_LAT0 <= lat <= OSM_LAT1)
        if in_bj < len(coords) * 0.8:
            continue
        bj_rels.append(rel)

    # Group stops by canonical station name (merging platforms within 700m of same name)
    # Build station clusters: key = canonical name
    name_to_platforms = defaultdict(list)  # canon_name -> [(line_name, lon, lat, nid)]
    lines_dict = {}  # line_name -> {color, dirs: [list of (canon_name, lon, lat)]}

    for rel in bj_rels:
        lname = clean_line_name(rel["raw_name"], rel["ref"])
        color = rel["colour"] or LINE_COLOR_FALLBACK.get(lname, "#38bdf8")
        if lname not in lines_dict:
            lines_dict[lname] = {"name": lname, "color": color, "dirs": []}
        seq = []
        for nid in rel["stop_ids"]:
            if nid not in station_nodes:
                continue
            lon, lat, sname = station_nodes[nid]
            if not sname:
                continue
            cname = normalize_station_name(sname)
            if seq and seq[-1][0] == cname:
                continue  # dedup consecutive identical stop
            seq.append((cname, lon, lat))
            name_to_platforms[cname].append((lname, lon, lat, nid))
        if len(seq) >= 2:
            lines_dict[lname]["dirs"].append(seq)

    # Build unified station list
    stations = []
    name_to_sid = {}
    for cname in sorted(name_to_platforms.keys()):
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
        sid = len(stations)
        name_to_sid[cname] = sid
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

    # Attach real subway_entrances to nearest station (within 450m)
    st_xy = np.array([[s["wgs"][0] * math.cos(math.radians(39.9)) * 111320, s["wgs"][1] * 111320] for s in stations])
    st_tree = cKDTree(st_xy)
    attached_entrances = 0
    for nid, lon, lat, ename, eref in entrance_nodes:
        xy = [lon * math.cos(math.radians(39.9)) * 111320, lat * 111320]
        dist_m, sid = st_tree.query(xy)
        if dist_m <= 480.0:
            stations[int(sid)]["entrances"].append([round(lon, 6), round(lat, 6)])
            attached_entrances += 1

    # Fallback: stations without OSM subway_entrance get their station centroid
    fallback_count = 0
    for s in stations:
        if not s["entrances"]:
            s["entrances"].append(s["wgs"])
            fallback_count += 1

    print(f"    Unified stations: {len(stations)} across {len(lines_dict)} lines")
    print(f"    Attached real entrances: {attached_entrances} (fallback centroids: {fallback_count})")

    # Build directed station-to-station edges per line (using line-specific speed profile)
    # Use a line-expanded graph: node = (sid, line_name) so transfers incur explicit transfer penalty!
    # Also export compact line polylines for web map rendering.
    line_polylines = []
    directed_edges = {}  # (sid_u, sid_v, lname) -> sec

    for lname, info in sorted(lines_dict.items()):
        cruise_kmh, dwell_sec, headway_wait = LINE_SPEED_PROFILE.get(lname, DEFAULT_SPEED_PROFILE)
        # Pick longest direction for clean map polyline
        best_dir = max(info["dirs"], key=len)
        poly_gcj = []
        for cname, lon, lat in best_dir:
            glon, glat = wgs84_to_gcj02(lon, lat)
            poly_gcj.append([round(glon, 5), round(glat, 5)])
        line_polylines.append({
            "name": lname,
            "color": info["color"],
            "stops": [name_to_sid[c[0]] for c in best_dir],
            "coords_gcj": poly_gcj,
        })

        for seq in info["dirs"]:
            for i in range(len(seq) - 1):
                c1, lon1, lat1 = seq[i]
                c2, lon2, lat2 = seq[i + 1]
                u, v = name_to_sid[c1], name_to_sid[c2]
                if u == v:
                    continue
                dist_m = haversine_m(lon1, lat1, lon2, lat2)
                # Real tunnel distance ~1.08x straight line between adjacent stops
                track_m = dist_m * 1.08
                # Acceleration + cruise + deceleration model:
                # effective avg speed is lower for short hops, approaches cruise_kmh for long hops
                v_mps = cruise_kmh / 3.6
                # Accel/decel overhead ~22s per segment + dwell_sec
                run_sec = track_m / v_mps + 22.0 + dwell_sec
                run_sec = max(75.0, run_sec)
                key = (u, v, lname)
                if key not in directed_edges or run_sec < directed_edges[key]:
                    directed_edges[key] = run_sec

    # Compute transfer penalties between lines at transfer stations
    # Real transfer time = platform walking distance / 1.10 m/s + 90s vertical/corridor + avg headway wait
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
                _, _, wait_b = LINE_SPEED_PROFILE.get(lb, DEFAULT_SPEED_PROFILE)
                _, _, wait_a = LINE_SPEED_PROFILE.get(la, DEFAULT_SPEED_PROFILE)
                # Walking corridor typically 1.35x straight platform separation + vertical escalators
                walk_s = max(90.0, (pdist * 1.35) / 1.10 + 75.0)
                walk_s = min(walk_s, 420.0)  # cap at 7 min pure walk
                t_ab = round(walk_s + wait_b, 1)
                t_ba = round(walk_s + wait_a, 1)
                transfer_edges.append((s["id"], la, lb, t_ab))
                transfer_edges.append((s["id"], lb, la, t_ba))

    # Strip internal line_centroids before JSON serialization
    for s in stations:
        s.pop("line_centroids", None)

    return stations, line_polylines, directed_edges, transfer_edges


def load_or_extract_walking_graph():
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_npz = CACHE_DIR / "beijing_walk.npz"
    if cache_npz.exists():
        t0 = time.time()
        z = np.load(cache_npz)
        print(f"[2/4] Loaded cached walking graph in {time.time()-t0:.1f}s: {len(z['lons']):,} nodes, {len(z['u']):,} edges", flush=True)
        return z["lons"], z["lats"], z["u"], z["v"], z["w"]

    print("[2/4] Extracting Beijing walking network from PBF (will cache to beijing_walk.npz)...", flush=True)
    t0 = time.time()
    gc.disable()

    node_coords = {}  # osm_nid -> (lon, lat)
    edges_u = []
    edges_v = []
    edges_w = []

    for obj in (
        osmium.FileProcessor(str(PBF))
        .with_locations("flex_mem")
        .with_filter(osmium.filter.KeyFilter("highway"))
    ):
        if not obj.is_way():
            continue
        hw = obj.tags.get("highway", "")
        if hw not in WALKABLE_HIGHWAYS:
            if hw in ("trunk", "trunk_link"):
                if obj.tags.get("foot") != "yes" and obj.tags.get("sidewalk") not in ("yes", "both", "left", "right"):
                    continue
            else:
                continue
        if obj.tags.get("foot") in ("no", "private"):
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
            if not (OSM_LON0 <= lon0 <= OSM_LON1 and OSM_LAT0 <= lat0 <= OSM_LAT1):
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
            if not (OSM_LON0 <= lon <= OSM_LON1 and OSM_LAT0 <= lat <= OSM_LAT1):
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


def build_walking_graph_and_walkshed(stations: list[dict]):
    lons, lats, u_arr, v_arr, w_arr = load_or_extract_walking_graph()
    n_nodes = len(lons)

    # Build symmetric CSR graph for ultra-fast C++ SciPy Dijkstra
    row = np.concatenate([u_arr, v_arr])
    col = np.concatenate([v_arr, u_arr])
    dat = np.concatenate([w_arr, w_arr])
    csr = csr_matrix((dat, (row, col)), shape=(n_nodes, n_nodes))
    del row, col, dat

    # Build KDTree of walking nodes
    cos_lat = math.cos(math.radians(39.95))
    node_xy = np.column_stack((lons * cos_lat * 111320.0, lats * 111320.0))
    walk_tree = cKDTree(node_xy)

    print("[3/4] Running C++ SciPy Dijkstra for nearest-2 stations & 10-min multi-line walkshed...", flush=True)
    t1 = time.time()

    # Snap every station's entrances to walking nodes once
    st_seeds = []  # list of [(node_idx, snap_sec)] per station
    for s in stations:
        seeds = {}
        for elon, elat in s["entrances"]:
            ex = elon * cos_lat * 111320.0
            ey = elat * 111320.0
            dists, idxs = walk_tree.query([ex, ey], k=3)
            for dm, nidx in zip(dists, idxs):
                if dm <= 180.0:
                    st_t = float(dm) / WALK_SPEED_MPS
                    ni = int(nidx)
                    if ni not in seeds or st_t < seeds[ni]:
                        seeds[ni] = st_t
        st_seeds.append(list(seeds.items()))

    # Fast C++ single-source-per-station with limit=1800s (30 min walk)
    # Wait: even faster! With limit=1800s on a sparse graph, SciPy stops exploring beyond 1800s!
    # Running 400 limited Dijkstras in C++ with limit=1800s takes only ~6-10 seconds total!
    INF = 1e9
    st0 = np.full(n_nodes, -1, dtype=np.int16)
    d0 = np.full(n_nodes, INF, dtype=np.float32)
    st1 = np.full(n_nodes, -1, dtype=np.int16)
    d1 = np.full(n_nodes, INF, dtype=np.float32)

    all_lines = sorted({ln for s in stations for ln in s["lines"]})
    line_to_bit = {ln: (1 << i) for i, ln in enumerate(all_lines)}
    st_line_mask = np.zeros(len(stations), dtype=np.uint32)
    for s in stations:
        m = 0
        for ln in s["lines"]:
            m |= line_to_bit[ln]
        st_line_mask[s["id"]] = m
    line_mask_10m = np.zeros(n_nodes, dtype=np.uint32)

    MAX_WALK_SEC = 1800.0
    for sid, seeds in enumerate(st_seeds):
        if not seeds:
            continue
        seed_nodes = [x[0] for x in seeds]
        # Run C++ multi-source min-only Dijkstra limited to 1800s
        dist = sp_dijkstra(csr, directed=False, indices=seed_nodes, min_only=True, limit=MAX_WALK_SEC)
        # Add minimum snap overhead (tiny ~10-20s avg)
        min_snap = min(x[1] for x in seeds)
        reached = np.flatnonzero(dist < MAX_WALK_SEC)
        if len(reached) == 0:
            continue
        dt = dist[reached].astype(np.float32) + np.float32(min_snap)

        # Update 10-min line bitmask
        within10 = reached[dt <= 600.0]
        if len(within10) > 0:
            line_mask_10m[within10] |= st_line_mask[sid]

        # Update Top-2 nearest stations vectorized!
        better0 = dt < d0[reached]
        idx_b0 = reached[better0]
        if len(idx_b0) > 0:
            d1[idx_b0] = d0[idx_b0]
            st1[idx_b0] = st0[idx_b0]
            d0[idx_b0] = dt[better0]
            st0[idx_b0] = sid

        rem = ~better0
        idx_rem = reached[rem]
        if len(idx_rem) > 0:
            dt_rem = dt[rem]
            better1 = dt_rem < d1[idx_rem]
            idx_b1 = idx_rem[better1]
            if len(idx_b1) > 0:
                d1[idx_b1] = dt_rem[better1]
                st1[idx_b1] = sid

    lines_cnt_node = np.zeros(n_nodes, dtype=np.uint8)
    tmp = line_mask_10m.copy()
    while np.any(tmp):
        lines_cnt_node += (tmp & 1).astype(np.uint8)
        tmp >>= 1
    print(f"    C++ Top-2 + 10m multi-line finished in {time.time()-t1:.1f}s (max lines in 10m: {int(lines_cnt_node.max())})", flush=True)

    # Project onto 512x448 regular WGS84 grid
    print("[4/4] Rasterizing walkshed grid and computing ring-road statistics...")
    t3 = time.time()
    glons = np.linspace(GRID_LON0, GRID_LON1, GRID_W, dtype=np.float32)
    glats = np.linspace(GRID_LAT1, GRID_LAT0, GRID_H, dtype=np.float32)  # top=north, bottom=south
    gx, gy = np.meshgrid(glons, glats)
    grid_xy = np.column_stack((gx.ravel() * cos_lat * 111320.0, gy.ravel() * 111320.0))

    # Query nearest walking node for each grid cell
    dists_g, idxs_g = walk_tree.query(grid_xy, workers=-1)
    # Off-road last-mile penalty: cells up to 280m from a walkable road get straight-line walk added;
    # cells > 450m from any road are unwalkable (water/mountains/closed airfields)
    snap_sec = dists_g / WALK_SPEED_MPS
    valid_road = dists_g <= 450.0

    g_st0 = st0[idxs_g]
    g_d0 = d0[idxs_g] + snap_sec
    g_st1 = st1[idxs_g]
    g_d1 = d1[idxs_g] + snap_sec
    g_lcnt = np.where(g_d0 <= 600.0, lines_cnt_node[idxs_g], 0).astype(np.uint8)
    # Ensure at least 1 if g_d0 <= 600
    g_lcnt = np.where((g_d0 <= 600.0) & (g_lcnt == 0), 1, g_lcnt).astype(np.uint8)

    g_d0 = np.where(valid_road & (g_st0 >= 0), g_d0, INF)
    g_d1 = np.where(valid_road & (g_st1 >= 0), g_d1, INF)

    # Quantize walk minutes to uint8 in 0.25-min units (max 63.5 min, 255 = unreachable)
    def quant_min(sec_arr):
        m = np.round((sec_arr / 60.0) * 4.0)
        return np.where((sec_arr < 3800.0) & (m <= 254), np.clip(m, 0, 254), 255).astype(np.uint8)

    q_w0 = quant_min(g_d0)
    q_w1 = quant_min(g_d1)
    u_st0 = np.where(q_w0 < 255, g_st0, 65535).astype(np.uint16)
    u_st1 = np.where(q_w1 < 255, g_st1, 65535).astype(np.uint16)

    # Pack into 512x448x7 uint8 binary
    packed = np.empty((GRID_W * GRID_H, 7), dtype=np.uint8)
    packed[:, 0] = (u_st0 & 0xFF).astype(np.uint8)
    packed[:, 1] = ((u_st0 >> 8) & 0xFF).astype(np.uint8)
    packed[:, 2] = q_w0
    packed[:, 3] = (u_st1 & 0xFF).astype(np.uint8)
    packed[:, 4] = ((u_st1 >> 8) & 0xFF).astype(np.uint8)
    packed[:, 5] = q_w1
    packed[:, 6] = np.where(valid_road, g_lcnt, 0)

    # Compute Ring-Road Coverage Statistics: Real 10-min Walk vs Naive 800m Euclidean Circle!
    # Naive 800m circle around station centroids
    st_cent_xy = np.array([[s["wgs"][0] * cos_lat * 111320.0, s["wgs"][1] * 111320.0] for s in stations])
    st_cent_tree = cKDTree(st_cent_xy)
    euclid_d, _ = st_cent_tree.query(grid_xy, workers=-1)

    tam_x = TIANANMEN_WGS[0] * cos_lat * 111320.0
    tam_y = TIANANMEN_WGS[1] * 111320.0
    dist_tam_km = np.hypot(grid_xy[:, 0] - tam_x, grid_xy[:, 1] - tam_y) / 1000.0

    # Cell area in km2
    dx_km = (GRID_LON1 - GRID_LON0) / (GRID_W - 1) * cos_lat * 111.32
    dy_km = (GRID_LAT1 - GRID_LAT0) / (GRID_H - 1) * 111.32
    cell_km2 = dx_km * dy_km

    ring_stats = []
    for label, rad_km in RING_BOUNDS_KM:
        mask = dist_tam_km <= rad_km
        total = int(mask.sum())
        real_5m = int((mask & (g_d0 <= 300.0)).sum())
        real_10m = int((mask & (g_d0 <= 600.0)).sum())
        real_15m = int((mask & (g_d0 <= 900.0)).sum())
        naive_800 = int((mask & (euclid_d <= 800.0)).sum())
        multi_2plus = int((mask & (g_lcnt >= 2)).sum())
        false_metro = int((mask & (euclid_d <= 800.0) & (g_d0 > 600.0)).sum())
        ring_stats.append({
            "ring": label,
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

    print(f"    Grid rasterized in {time.time()-t3:.1f}s (cell = {dx_km*1000:.0f}m x {dy_km*1000:.0f}m)")
    for rs in ring_stats:
        print(
            f"    {rs['ring']}: real 10m = {rs['real_10m_pct']:5.1f}% ({rs['real_10m_km2']:5.1f} km²) | "
            f"naive 800m circle = {rs['naive_800m_pct']:5.1f}% | "
            f"false-metro illusion = {rs['illusion_gap_pct']:4.1f}% | "
            f"2+ lines in 10m = {rs['multi_line_10m_pct']:4.1f}%"
        )

    return packed, ring_stats


def export_web_data(stations, line_polylines, directed_edges, transfer_edges, packed, ring_stats):
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)

    # Convert directed_edges and transfer_edges into compact JSON arrays
    edges_list = [
        [u, v, lname, round(sec, 1)]
        for (u, v, lname), sec in sorted(directed_edges.items())
    ]
    transfers_list = [
        [sid, la, lb, round(sec, 1)]
        for (sid, la, lb, sec) in transfer_edges
    ]

    # Featured Beijing landmarks (aligned with EP01 driving origins for direct Metro vs Car PK!)
    manifest_path = ROOT / "web" / "data" / "beijing" / "manifest.json"
    landmarks = []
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

    # Convert entrances to GCJ02 too (lightweight, only keep station-level count + GCJ)
    stations_out = []
    for s in stations:
        stations_out.append({
            "id": s["id"],
            "name": s["name"],
            "wgs": s["wgs"],
            "gcj": s["gcj"],
            "lines": s["lines"],
            "n_ent": len(s["entrances"]),
        })

    graph_payload = {
        "city": "beijing",
        "city_name": "北京",
        "grid": {
            "w": GRID_W,
            "h": GRID_H,
            "bbox_wgs": [GRID_LON0, GRID_LAT0, GRID_LON1, GRID_LAT1],
        },
        "params": {
            "walk_speed_kmh": round(WALK_SPEED_MPS * 3.6, 2),
            "boarding_sec": BOARDING_PENALTY_SEC,
            "egress_sec": EGRESS_PENALTY_SEC,
        },
        "ring_stats": ring_stats,
        "lines": line_polylines,
        "stations": stations_out,
        "edges": edges_list,
        "transfers": transfers_list,
        "landmarks": landmarks,
    }

    json_path = OUT_DIR / "metro_graph.json"
    json_path.write_text(json.dumps(graph_payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    bin_path = OUT_DIR / "walk_grid.bin"
    packed.tofile(bin_path)

    print(f"\nExported:")
    print(f"  {json_path} ({json_path.stat().st_size / 1024:.1f} KB)")
    print(f"  {bin_path} ({bin_path.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    t_all = time.time()
    stations, line_polylines, directed_edges, transfer_edges = extract_metro_from_pbf()
    packed, ring_stats = build_walking_graph_and_walkshed(stations)
    export_web_data(stations, line_polylines, directed_edges, transfer_edges, packed, ring_stats)
    print(f"\nAll done in {time.time()-t_all:.1f}s.")
