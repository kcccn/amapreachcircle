"""Before-vs-After benchmark (BPR-v4 baseline vs BPR-v5 universal physics + Metro audit)
on all accumulated multi-day OD observations in data/cache/corridor_obs/2026-12-*.jsonl.
"""
import ctypes
import heapq
import json
import math
import statistics
import sys
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
import commute_engine as ce
from config import CACHE, ROOT
from coord import gcj02_to_wgs84

# Original v4 Beijing diurnal curve & parameters for exact Before comparison
V4_DIURNAL_DELAY_BEIJING = np.array([
    1.00, 1.00, 1.00, 1.00, 1.00, 1.00, 1.03, 1.45, 1.88, 1.86, 1.72, 1.42, 1.25,
    1.18, 1.22, 1.26, 1.34, 1.55, 1.98, 2.08, 2.04, 1.84, 1.50, 1.24, 1.16, 1.12, 1.04, 1.00,
], dtype=np.float64)


def load_all_obs():
    obs_dir = CACHE / "corridor_obs"
    files = sorted(obs_dir.glob("2026-12-*.jsonl"))
    recs = []
    for f in files:
        for ln in f.read_text(encoding="utf-8").splitlines():
            if ln.strip():
                r = json.loads(ln)
                if not r["slot"].endswith(("_baseline", "_init")):
                    recs.append(r)
    return files, recs


def v4_upgrade_tfree(g, ref_wgs):
    coords, indptr, indices, cls = g["coords"], g["indptr"], g["indices"], g["cls"]
    clon, clat = ref_wgs
    cos_lat = math.cos(math.radians(clat))
    u_all = np.repeat(np.arange(len(indptr) - 1, dtype=np.int32), np.diff(indptr))
    edge_len = np.hypot(
        (coords[indices, 0] - coords[u_all, 0]) * 111320.0 * cos_lat,
        (coords[indices, 1] - coords[u_all, 1]) * 110540.0,
    ).astype(np.float32)

    if "t_drive" in g and "has_sig" in g:
        return np.ascontiguousarray((g["t_drive"] + g["has_sig"] * 10.0).astype(np.float32)), edge_len, u_all

    old_eff = np.array([90.0, 38.25, 61.2, 30.4, 33.6, 21.0, 22.3, 15.0, 16.8, 13.2, 14.4, 10.4, 8.25], dtype=np.float32)
    new_eff = np.array([ce.DEFAULT_SPEED[k] * ce.MAXSPEED_DISCOUNT[k] for k in ce.CLASS_LIST], dtype=np.float32)
    ratio = old_eff / new_eff
    t_old = g["t_free"]
    est_drive = edge_len / (old_eff[cls] / 3.6)
    est_sig = np.clip(t_old - est_drive, 0.0, 12.0)
    t_free = np.maximum(0.2, t_old - est_sig) * ratio[cls] + est_sig
    return np.ascontiguousarray(t_free.astype(np.float32)), edge_len, u_all


def v4_build_fields(coords, indptr, indices, cls, edge_len, u_all):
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
    kde = gaussian_filter(H, sigma=3.0 / RES)
    urban_vals = kde[kde > 0.5]
    p95 = float(np.percentile(urban_vals, 95))
    rho_grid = kde / p95
    kde_macro = gaussian_filter(H, sigma=8.0 / RES)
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
    rho_eff = np.ascontiguousarray(rho_grid[ix, iy].astype(np.float32) * ce.BPR_BETA[cls], dtype=np.float32)
    tidal_eff = np.ascontiguousarray(np.where(cls <= 5, 0.12 * grad_out, 0.0), dtype=np.float32)
    nix = np.clip(((xy_km[:, 0] - xmin) / RES).astype(np.int32), 0, nx - 1)
    niy = np.clip(((xy_km[:, 1] - ymin) / RES).astype(np.int32), 0, ny - 1)
    node_rho = rho_grid[nix, niy].astype(np.float32)
    return rho_eff, tidal_eff, node_rho, xy_km, (mlon, mlat, cos_lat)


def v4_tidal_sign(clock_sec):
    h = (clock_sec % 86400.0) / 3600.0
    if 6.5 <= h <= 11.0:
        return -float(np.interp(h, [6.5, 7.5, 9.5, 11.0], [0.0, 1.0, 1.0, 0.0]))
    if 15.5 <= h <= 20.5:
        return float(np.interp(h, [15.5, 16.75, 19.0, 20.5], [0.0, 1.0, 1.0, 0.0]))
    return 0.0


def v4_dijkstra_bpr(indptr, indices, t_free, rho_eff, tidal_eff, start_idx, depart_sec, q_curve, a_calib, max_sec=10800.0):
    max_min = int(max_sec // 60) + 2
    q_lut = np.ascontiguousarray(
        [float(np.interp(((depart_sec + m * 60.0) % 86400.0) / 3600.0, ce.DIURNAL_HOURS, q_curve)) for m in range(max_min)],
        dtype=np.float64,
    )
    if float(q_lut.max()) <= 1e-4:
        return ce.dijkstra_static(indptr, indices, t_free, start_idx, max_sec=max_sec)
    ts_lut = np.ascontiguousarray([v4_tidal_sign(depart_sec + m * 60.0) for m in range(max_min)], dtype=np.float64)
    n = len(indptr) - 1
    out = np.empty(n, dtype=np.float64)
    ce._C_LIB.td_dijkstra_bpr(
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


def v4_calibrate_a(indptr, indices, t_free, rho_eff, tidal_eff, node_rho, q_curve, target_1800):
    urban = np.where((node_rho > 0.75) & (np.diff(indptr) > 0))[0]
    rng = np.random.default_rng(42)
    starts = rng.choice(urban, size=10, replace=False)
    targets = rng.choice(urban, size=35, replace=False)
    f_dfs = {int(s): ce.dijkstra_static(indptr, indices, t_free, int(s), max_sec=3600.0) for s in starts}
    a = 1.20
    for _ in range(4):
        with ThreadPoolExecutor(max_workers=8) as ex:
            drs = list(ex.map(lambda s: v4_dijkstra_bpr(indptr, indices, t_free, rho_eff, tidal_eff, int(s), 18 * 3600.0, q_curve, a, max_sec=10800.0), starts))
        f_tot, r_tot = 0.0, 0.0
        for s, dr in zip(starts, drs):
            df = f_dfs[int(s)]
            ok = np.isfinite(df[targets]) & (df[targets] > 240.0) & np.isfinite(dr[targets])
            f_tot += float(np.sum(df[targets][ok]))
            r_tot += float(np.sum(dr[targets][ok]))
        cur_D = r_tot / max(1.0, f_tot)
        ratio = (target_1800 - 1.0) / max(0.05, cur_D - 1.0)
        a = float(np.clip(a * (ratio ** 0.85), 0.10, 8.0))
    return a


def summarize_driving(city, version_label, indptr, indices, t_free, rho_eff, tidal_eff, a_cal, q_curve, bpr_fn, rmap, by_rs, slots):
    origins = sorted({x[0] for x in rmap.values()})
    tasks = [(u, s, ce.parse_hhmm(s)) for s in slots for u in origins]
    with ThreadPoolExecutor(max_workers=8) as ex:
        res = list(ex.map(lambda x: bpr_fn(indptr, indices, t_free, rho_eff, tidal_eff, int(x[0]), x[2], q_curve, a_cal, max_sec=10800.0), tasks))
    dc = {(u, s): r for (u, s, _), r in zip(tasks, res)}

    all_apes, all_errs = [], []
    ff_apes, ff_errs, ff_min_apes = [], [], []
    am_apes, am_errs, mid_apes, pm_apes, pm_errs, pk_apes, pk_errs = [], [], [], [], [], [], []
    for (cid, d), (u, v) in rmap.items():
        for s in slots:
            if (cid, d, s) not in by_rs:
                continue
            durs = [x["driving"]["duration_s"] for x in by_rs[(cid, d, s)]]
            o = statistics.median(durs)
            p = float(dc[(u, s)][v])
            if not math.isfinite(p):
                continue
            ape = abs(p - o) / o
            err = (p - o) / o
            all_apes.append(ape)
            all_errs.append(err)
            if s == "03:00":
                ff_apes.append(ape)
                ff_errs.append(err)
                omn = min(durs)
                ff_min_apes.append(abs(p - omn) / omn)
            if s in ("07:30", "08:00", "08:30"):
                am_apes.append(ape); am_errs.append(err)
                pk_apes.append(ape); pk_errs.append(err)
            if s in ("10:30", "12:00", "14:00"):
                mid_apes.append(ape)
            if s in ("17:00", "17:30", "18:00"):
                pm_apes.append(ape); pm_errs.append(err)
                pk_apes.append(ape); pk_errs.append(err)

    cids = sorted({k[0] for k in rmap})
    ol, pl = [], []
    for cid in cids:
        if (cid, "ab", "08:00") in by_rs and (cid, "ba", "08:00") in by_rs:
            u1, v1 = rmap[(cid, "ab")]
            u2, v2 = rmap[(cid, "ba")]
            o1 = statistics.median([x["driving"]["duration_s"] for x in by_rs[(cid, "ab", "08:00")]])
            o2 = statistics.median([x["driving"]["duration_s"] for x in by_rs[(cid, "ba", "08:00")]])
            p1, p2 = float(dc[(u1, "08:00")][v1]), float(dc[(u2, "08:00")][v2])
            if math.isfinite(p1) and math.isfinite(p2) and p1 > 0 and p2 > 0:
                ol.append(math.log(o1 / o2))
                pl.append(math.log(p1 / p2))
    r08 = float(np.corrcoef(ol, pl)[0, 1]) if len(ol) > 2 else 0.0

    print(
        f"  [{version_label:11s} a={a_cal:4.2f}] "
        f"All={statistics.mean(all_apes)*100:5.2f}% (med {statistics.median(all_apes)*100:4.1f}%, bias {statistics.mean(all_errs)*100:+5.1f}%) | "
        f"03h={statistics.mean(ff_apes)*100:5.2f}% (min03={statistics.mean(ff_min_apes)*100:5.2f}%, bias {statistics.mean(ff_errs)*100:+5.1f}%) | "
        f"AM={statistics.mean(am_apes)*100:5.2f}% ({statistics.mean(am_errs)*100:+4.0f}%) | "
        f"Mid={statistics.mean(mid_apes)*100:5.2f}% | "
        f"PM={statistics.mean(pm_apes)*100:5.2f}% ({statistics.mean(pm_errs)*100:+4.0f}%) | "
        f"Peak={statistics.mean(pk_apes)*100:5.2f}% ({statistics.mean(pk_errs)*100:+4.0f}%) | "
        f"r08={r08:+.2f}",
        flush=True,
    )


def eval_metro(recs):
    print("\n=== METRO ACCURACY SUMMARY (vs 2026-12-15 Amap 08:00 & 18:00 Transit) ===", flush=True)
    for city in ("beijing", "shanghai"):
        g = json.loads((ROOT / "web" / "data" / f"{city}_metro" / "metro_graph.json").read_text(encoding="utf-8"))
        st = g["stations"]
        params = g.get("params", {})
        entry_s = float(params.get("entry_sec", 90.0))
        exit_s = float(params.get("exit_sec", 60.0))
        adj = defaultdict(list)
        for u, v, ln, w in g["edges"]:
            adj[(u, ln)].append(((v, ln), float(w)))
            adj[(v, ln)].append(((u, ln), float(w)))
        for sidx, l1, l2, w in g["transfers"]:
            adj[(sidx, l1)].append(((sidx, l2), float(w)))
            adj[(sidx, l2)].append(((sidx, l1), float(w)))

        def get_ll(s):
            return s["wgs"] if "wgs" in s else (s.get("lng", s.get("lon")), s["lat"])

        for slot in ("08:00", "18:00"):
            trecs = [r for r in recs if r.get("city_group") == city and r["slot"] == slot and (r.get("transit") or {}).get("duration_s")]
            if not trecs:
                continue
            apes_all, apes_clean, errs_clean = [], [], []
            for r in trecs:
                tr = r["transit"]
                obs = tr["duration_s"]
                ow = gcj02_to_wgs84(*r["origin_gcj"])
                dw = gcj02_to_wgs84(*r["dest_gcj"])

                def nearest(w):
                    best = None
                    for i, s in enumerate(st):
                        lo, la = get_ll(s)
                        d = math.hypot((lo - w[0]) * 111320 * math.cos(math.radians(w[1])), (la - w[1]) * 110540)
                        if best is None or d < best[0]:
                            best = (d, i, s.get("lines", []))
                    return best

                nu, nv = nearest(ow), nearest(dw)
                dist = {}
                pq = []
                for ln in nu[2]:
                    dist[(nu[1], ln)] = 0.0
                    heapq.heappush(pq, (0.0, (nu[1], ln)))
                rail_s = None
                while pq:
                    d, u = heapq.heappop(pq)
                    if d > dist.get(u, 1e18):
                        continue
                    if u[0] == nv[1]:
                        rail_s = d
                        break
                    for v, w in adj[u]:
                        if d + w < dist.get(v, 1e18):
                            dist[v] = d + w
                            heapq.heappush(pq, (d + w, v))
                if rail_s is None:
                    continue
                pred = rail_s + entry_s + exit_s + 90.0 + (nu[0] + nv[0])
                ape = abs(pred - obs) / obs
                err = (pred - obs) / obs
                apes_all.append(ape)
                if tr.get("walking_m", 0) < 2500:
                    apes_clean.append(ape)
                    errs_clean.append(err)
            print(
                f"  {city:8s} {slot}: All(N={len(apes_all):2d}) MAPE={statistics.mean(apes_all)*100:5.2f}% med={statistics.median(apes_all)*100:4.1f}% | "
                f"Valid metro(walk<2.5km, N={len(apes_clean):2d}) MAPE={statistics.mean(apes_clean)*100:5.2f}% med={statistics.median(apes_clean)*100:4.1f}% bias={statistics.mean(errs_clean)*100:+.1f}%",
                flush=True,
            )


def main():
    t0 = time.perf_counter()
    files, all_recs = load_all_obs()
    driving_recs = [r for r in all_recs if (r.get("driving") or {}).get("duration_s")]
    print(f"Loaded {len(driving_recs)} driving recs from {[f.name for f in files]}", flush=True)

    for city in ("beijing", "shanghai"):
        cfg = ce.CITIES[city]
        crecs = [r for r in driving_recs if r.get("city_group") == city]
        routes = sorted({(r["corridor_id"], r["direction"]) for r in crecs})
        slots = sorted({r["slot"] for r in crecs})
        by_rs = defaultdict(list)
        for r in crecs:
            by_rs[(r["corridor_id"], r["direction"], r["slot"])].append(r)

        nf_all, nf_pk = [], []
        for rs in by_rs.values():
            if len(rs) >= 2:
                durs = [x["driving"]["duration_s"] for x in rs]
                med = statistics.median(durs)
                for x in rs:
                    err = abs(x["driving"]["duration_s"] - med) / med
                    nf_all.append(err)
                    if x["slot"] in ("07:30", "08:00", "08:30", "17:00", "17:30", "18:00"):
                        nf_pk.append(err)

        g = np.load(ce.GRAPH_DIR / f"{city}.npz")
        coords = g["coords"]
        indptr = np.ascontiguousarray(g["indptr"], dtype=np.int32)
        indices = np.ascontiguousarray(g["indices"], dtype=np.int32)
        cls = g["cls"]

        # Map corridor endpoints
        mlon, mlat = float(np.median(coords[:, 0])), float(np.median(coords[:, 1]))
        cos_lat = math.cos(math.radians(mlat))
        xy_km = np.column_stack([(coords[:, 0] - mlon) * 111.32 * cos_lat, (coords[:, 1] - mlat) * 110.54])
        tree = cKDTree(xy_km)
        rmap = {}
        for cid, d in routes:
            r0 = (by_rs.get((cid, d, "08:00")) or by_rs.get((cid, d, "03:00")))[0]
            ow, dw = gcj02_to_wgs84(*r0["origin_gcj"]), gcj02_to_wgs84(*r0["dest_gcj"])
            _, u = tree.query([(ow[0] - mlon) * 111.32 * cos_lat, (ow[1] - mlat) * 110.54])
            _, v = tree.query([(dw[0] - mlon) * 111.32 * cos_lat, (dw[1] - mlat) * 110.54])
            rmap[(cid, d)] = (int(u), int(v))

        print(f"\n=== DRIVING BENCHMARK: {city.upper()} (routes={len(rmap)}, slots={len(slots)}, dates={sorted({r['run_date'] for r in crecs})}) ===", flush=True)
        if nf_all:
            print(f"  Multi-day noise floor (n={len(nf_all)}): all={statistics.mean(nf_all)*100:.2f}% | peak={statistics.mean(nf_pk)*100:.2f}%", flush=True)

        # v4 Baseline
        tf4, elen4, u4 = v4_upgrade_tfree(g, cfg["bbox_center_wgs"])
        rho4, tid4, nrho4, _, _ = v4_build_fields(coords, indptr, indices, cls, elen4, u4)
        q4 = np.power(np.maximum(0.0, V4_DIURNAL_DELAY_BEIJING - 1.0) / (float(V4_DIURNAL_DELAY_BEIJING.max()) - 1.0), 0.25)
        a4 = v4_calibrate_a(indptr, indices, tf4, rho4, tid4, nrho4, q4, 2.04)
        summarize_driving(city, "v4 Baseline", indptr, indices, tf4, rho4, tid4, a4, q4, v4_dijkstra_bpr, rmap, by_rs, slots)

        # v5 Production engine (commute_engine.py)
        tf5, elen5, u5 = ce.upgrade_legacy_npz_in_memory(g, cfg["bbox_center_wgs"])
        rho5, tid5, nrho5, _, _ = ce.build_bpr_fields(coords, indptr, indices, cls, elen5, u5)
        d5 = cfg["diurnal_delay"]
        q5 = np.power(np.maximum(0.0, d5 - 1.0) / max(1e-6, float(d5.max()) - 1.0), 0.25)
        a5 = ce.calibrate_a(indptr, indices, tf5, rho5, tid5, nrho5, q5, cfg["target_1800_delay"])
        summarize_driving(city, "v5 Engine", indptr, indices, tf5, rho5, tid5, a5, q5, ce.dijkstra_bpr, rmap, by_rs, slots)

    eval_metro(all_recs)
    print(f"\nBenchmark finished in {time.perf_counter()-t0:.1f}s", flush=True)


if __name__ == "__main__":
    main()
