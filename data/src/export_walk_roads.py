"""Export metro 30-min walkshed walkable OSM roads for crisp 1px WebGL rendering.

Format (`WRD1`, gzipped to web/data/{city}_metro/walk_roads.bin.gz):
  Header (32 bytes, little-endian `<4sIIddf`):
    magic (4B): "WRD1"
    N (uint32): vertex count
    E (uint32): undirected edge count
    mx0 (float64): center GCJ-02 Mercator X (m)
    my0 (float64): center GCJ-02 Mercator Y (m)
    step_sec (float32): seconds per t_q unit (typically 7.5s)
  Body (N * 9 + E * 9 bytes):
    dx_dm: int32[N]   (round((mx - mx0) * 10))
    dy_dm: int32[N]   (round((my - my0) * 10))
    t_q:   uint8[N]   (0..240)
    u_idx: uint32[E]
    v_idx: uint32[E]
    tier:  uint8[E]   (0=trunk/primary, 1=secondary/tertiary, 2=local)
"""
from __future__ import annotations

import argparse
import gzip
import json
import struct
import time
from pathlib import Path

import numpy as np

from config import CACHE, ROOT

GRAPH_DIR = CACHE / "graphs"
WEB_DATA_DIR = ROOT / "web" / "data"
EARTH_R = 6378137.0


def wgs_to_gcj_vec(lon: np.ndarray, lat: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Vectorized WGS-84 -> GCJ-02 matching web/js/drive-app.js."""
    x = lon - 105.0
    y = lat - 35.0
    pi = np.pi

    t_lat = (
        -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * np.sqrt(np.abs(x))
        + ((20.0 * np.sin(6.0 * x * pi) + 20.0 * np.sin(2.0 * x * pi)) * 2.0) / 3.0
        + ((20.0 * np.sin(y * pi) + 40.0 * np.sin((y / 3.0) * pi)) * 2.0) / 3.0
        + ((160.0 * np.sin((y / 12.0) * pi) + 320.0 * np.sin((y * pi) / 30.0)) * 2.0) / 3.0
    )
    t_lon = (
        300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * np.sqrt(np.abs(x))
        + ((20.0 * np.sin(6.0 * x * pi) + 20.0 * np.sin(2.0 * x * pi)) * 2.0) / 3.0
        + ((20.0 * np.sin(x * pi) + 40.0 * np.sin((x / 3.0) * pi)) * 2.0) / 3.0
        + ((150.0 * np.sin((x / 12.0) * pi) + 300.0 * np.sin((x / 30.0) * pi)) * 2.0) / 3.0
    )

    a = 6378245.0
    ee = 0.00669342162296594323
    rad_lat = (lat / 180.0) * pi
    magic = 1.0 - ee * np.sin(rad_lat) ** 2
    sqrt_magic = np.sqrt(magic)
    d_lat = (t_lat * 180.0) / (((a * (1.0 - ee)) / (magic * sqrt_magic)) * pi)
    d_lon = (t_lon * 180.0) / ((a / sqrt_magic) * np.cos(rad_lat) * pi)
    return lon + d_lon, lat + d_lat


def export_city(city: str) -> None:
    t0 = time.perf_counter()
    metro_dir = WEB_DATA_DIR / f"{city}_metro"
    graph = json.loads((metro_dir / "metro_graph.json").read_text(encoding="utf-8"))
    patches_raw = np.frombuffer(gzip.decompress((metro_dir / "station_patches.bin.gz").read_bytes()), dtype=np.uint8)

    pc = graph["patch"]
    ps = int(pc["size"])
    phalf = ps // 2
    pstep = float(pc["step_min"])
    pcos = float(pc["cos_lat"])
    pcell = (2.0 * float(pc["half_m"])) / ps
    grid_dlon = pcell / (pcos * 111320.0)
    grid_dlat = pcell / 111320.0
    half_lon = float(pc["half_m"]) / (pcos * 111320.0)
    half_lat = float(pc["half_m"]) / 111320.0

    st_wgs = np.asarray([s["wgs"] for s in graph["stations"]], dtype=np.float64)
    min_lon, max_lon = float(st_wgs[:, 0].min()), float(st_wgs[:, 0].max())
    min_lat, max_lat = float(st_wgs[:, 1].min()), float(st_wgs[:, 1].max())
    grid_lon0 = min_lon - half_lon
    grid_lat1 = max_lat + half_lat
    grid_w = int(round((max_lon + half_lon - grid_lon0) / grid_dlon)) + 1
    grid_h = int(round((grid_lat1 - (min_lat - half_lat)) / grid_dlat)) + 1

    walk_min = np.full((grid_h, grid_w), 255, dtype=np.uint8)
    patches = patches_raw.reshape(len(st_wgs), ps, ps)
    st_gx = np.round((st_wgs[:, 0] - grid_lon0) / grid_dlon).astype(np.int32)
    st_gy = np.round((grid_lat1 - st_wgs[:, 1]) / grid_dlat).astype(np.int32)
    for s in range(len(st_wgs)):
        gx0, gy0 = int(st_gx[s]) - phalf, int(st_gy[s]) - phalf
        x0, x1 = max(0, gx0), min(grid_w, gx0 + ps)
        y0, y1 = max(0, gy0), min(grid_h, gy0 + ps)
        if x1 <= x0 or y1 <= y0:
            continue
        sub_p = patches[s, y0 - gy0 : y1 - gy0, x0 - gx0 : x1 - gx0]
        walk_min[y0:y1, x0:x1] = np.minimum(walk_min[y0:y1, x0:x1], sub_p)

    g = np.load(GRAPH_DIR / f"{city}.npz")
    coords = g["coords"].astype(np.float64)
    indptr = g["indptr"].astype(np.int32)
    indices = g["indices"].astype(np.int32)
    cls = g["cls"].astype(np.uint8)

    cgx = np.round((coords[:, 0] - grid_lon0) / grid_dlon).astype(np.int64)
    cgy = np.round((grid_lat1 - coords[:, 1]) / grid_dlat).astype(np.int64)
    in_grid = (cgx >= 0) & (cgx < grid_w) & (cgy >= 0) & (cgy < grid_h)
    node_t = np.full(len(coords), 255, dtype=np.uint8)
    node_t[in_grid] = walk_min[cgy[in_grid], cgx[in_grid]]

    u_all = np.repeat(np.arange(len(coords), dtype=np.int32), np.diff(indptr))
    v_all = indices
    keep_e = (cls >= 2) & (u_all != v_all) & (node_t[u_all] <= 240) & (node_t[v_all] <= 240)
    u_k = u_all[keep_e]
    v_k = v_all[keep_e]
    c_k = cls[keep_e]

    lo = np.minimum(u_k, v_k).astype(np.uint64)
    hi = np.maximum(u_k, v_k).astype(np.uint64)
    key = (lo << np.uint64(32)) | hi
    order = np.lexsort((c_k, key))
    key_s = key[order]
    first = np.empty(len(key_s), dtype=bool)
    if len(key_s):
        first[0] = True
        first[1:] = key_s[1:] != key_s[:-1]
    sel = order[first]
    u_e = lo[sel].astype(np.int32)
    v_e = hi[sel].astype(np.int32)
    cls_e = c_k[sel]

    used_nodes, inv = np.unique(np.concatenate([u_e, v_e]), return_inverse=True)
    e_cnt = len(u_e)
    u_out = inv[:e_cnt].astype("<u4")
    v_out = inv[e_cnt:].astype("<u4")

    tier = np.full(e_cnt, 2, dtype=np.uint8)
    tier[cls_e <= 9] = 1
    tier[cls_e <= 5] = 0

    kept_coords = coords[used_nodes]
    glon, glat = wgs_to_gcj_vec(kept_coords[:, 0], kept_coords[:, 1])
    mx = (glon * np.pi / 180.0) * EARTH_R
    my = np.log(np.tan(np.pi * 0.25 + (glat * np.pi / 180.0) * 0.5)) * EARTH_R
    mx0 = float(mx.mean()) if len(mx) else 0.0
    my0 = float(my.mean()) if len(my) else 0.0

    dx_dm = np.round((mx - mx0) * 10.0).astype("<i4")
    dy_dm = np.round((my - my0) * 10.0).astype("<i4")
    t_q = node_t[used_nodes].astype(np.uint8)

    n_cnt = len(used_nodes)
    header = struct.pack("<4sIIddf", b"WRD1", n_cnt, e_cnt, mx0, my0, float(pstep * 60.0))
    raw = header + dx_dm.tobytes() + dy_dm.tobytes() + t_q.tobytes() + u_out.tobytes() + v_out.tobytes() + tier.tobytes()
    gz = gzip.compress(raw, compresslevel=9, mtime=0)

    out_p = metro_dir / "walk_roads.bin.gz"
    out_p.write_bytes(gz)
    print(
        f"[{city}] Exported {out_p} | N={n_cnt:,}, E={e_cnt:,} | raw={len(raw)/1e6:.2f} MB -> gz={len(gz)/1e6:.2f} MB | {time.perf_counter()-t0:.1f}s",
        flush=True,
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--city", default="all", choices=["beijing", "shanghai", "all"])
    args = ap.parse_args()
    cities = ["beijing", "shanghai"] if args.city == "all" else [args.city]
    for c in cities:
        export_city(c)


if __name__ == "__main__":
    main()
