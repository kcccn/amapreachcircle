"""上海 380 点实测：3 项跨城通用物理修正的严谨消融实验（Ablation Study）。

杠杆 ①：自由流修正（自动检测地面干道平面交叉口补齐 OSM 漏标红绿灯 + 地面车速校准）
杠杆 ②：潮汐强度 BPR_ALPHA 扫描（0.12 -> 0.18 / 0.22 / 0.26）
杠杆 ③：空间核密度带宽 BPR_L_KM 扫描（3.0 -> 4.5 / 6.0 / 8.0 km）
"""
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
from coord import gcj02_to_wgs84

SH_CENTER_WGS = (121.4737, 31.2304)


def load_obs():
    obs_dir = Path("data/cache/corridor_obs")
    recs = []
    for fn in ["2026-12-09.jsonl", "2026-12-10.jsonl"]:
        for line in (obs_dir / fn).read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            r = json.loads(line)
            if r.get("city_group") == "shanghai" and (r.get("driving") or {}).get("duration_s"):
                recs.append(r)
    return recs


def build_custom_bpr_fields(coords, indptr, indices, cls, edge_len, u_all, L_km, alpha, beta=None):
    if beta is None:
        beta = ce.BPR_BETA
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
    kde = gaussian_filter(H, sigma=L_km / RES)
    urban_vals = kde[kde > 0.5]
    p95 = float(np.percentile(urban_vals, 95)) if len(urban_vals) > 0 else float(kde.max() + 1e-6)
    rho_grid = kde / p95

    kde_macro = gaussian_filter(H, sigma=max(8.0, L_km * 2.0) / RES)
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

    rho_eff = np.ascontiguousarray(rho_grid[ix, iy].astype(np.float32) * beta[cls], dtype=np.float32)
    tidal_eff = np.ascontiguousarray(np.where(cls <= 6, alpha * grad_out, 0.0), dtype=np.float32)

    nix = np.clip(((xy_km[:, 0] - xmin) / RES).astype(np.int32), 0, nx - 1)
    niy = np.clip(((xy_km[:, 1] - ymin) / RES).astype(np.int32), 0, ny - 1)
    node_rho = rho_grid[nix, niy].astype(np.float32)
    return rho_eff, tidal_eff, node_rho, xy_km, (mlon, mlat, cos_lat)


def detect_surface_intersections(coords, u_all, indices, cls, has_sig):
    """物理推导补灯：识别地面干道(primary/secondary/tertiary: cls 4..9)的平面交叉口(无向邻居>=3)，80m 去重。"""
    n = len(coords)
    # 统计每个节点在地面干道上的去重无向邻居数
    is_surf_art = (cls >= 4) & (cls <= 9)
    # 排除连接 motorway/trunk (cls <= 3) 的立交节点
    has_express = np.zeros(n, dtype=bool)
    exp_mask = cls <= 3
    has_express[u_all[exp_mask]] = True
    has_express[indices[exp_mask]] = True

    # 用边的起终点统计地面干道邻接集合大小（近似用度数：双向边每条算2，所以 degree >= 5 或用去重对）
    su = u_all[is_surf_art]
    sv = indices[is_surf_art]
    # 无向去重边 (min(u,v), max(u,v))
    a = np.minimum(su, sv).astype(np.int64)
    b = np.maximum(su, sv).astype(np.int64)
    pair_key = a * n + b
    uniq = np.unique(pair_key)
    ua = (uniq // n).astype(np.int32)
    ub = (uniq % n).astype(np.int32)
    deg = np.bincount(ua, minlength=n) + np.bincount(ub, minlength=n)

    # 候选平面信号交叉口：地面干道 >= 3 条路交汇，且不是高速立交
    cand = np.where((deg >= 3) & (~has_express))[0]
    # 80m 空间去重（与 commute_engine SIGNAL_DEDUP_M 一致）
    mlon, mlat = float(np.median(coords[:, 0])), float(np.median(coords[:, 1]))
    cos_lat = math.cos(math.radians(mlat))
    c_xy = np.column_stack([(coords[cand, 0] - mlon) * 111320.0 * cos_lat, (coords[cand, 1] - mlat) * 110540.0])
    # 优先保留已有 OSM 红绿灯，再贪心去重
    tree = cKDTree(c_xy)
    visited = np.zeros(len(cand), dtype=bool)
    is_inter_node = np.zeros(n, dtype=bool)
    # 按度数从高到低选（十字路口 deg>=4 优先于 T 字口 deg==3）
    order = np.argsort(-deg[cand])
    for idx_i in order:
        if visited[idx_i]:
            continue
        is_inter_node[cand[idx_i]] = True
        for j in tree.query_ball_point(c_xy[idx_i], 80.0):
            visited[j] = True

    # 仅对地面干道边的终点打上自动交叉口标记
    auto_sig = np.where(is_surf_art & is_inter_node[indices], 1, 0).astype(np.uint8)
    merged_sig = np.maximum(has_sig, auto_sig)
    return int(is_inter_node.sum()), merged_sig


def eval_fast(label, day1_recs, min_obs_dur, node_map, indptr, indices, t_free, rho_eff, tidal_eff, node_rho, d_curve, target_1800, verbose_routes=False):
    q_curve = np.power(np.maximum(0.0, d_curve - 1.0) / max(1e-6, float(d_curve.max()) - 1.0), 0.25)
    a_calib = ce.calibrate_a(indptr, indices, t_free, rho_eff, tidal_eff, node_rho, q_curve, target_1800)

    slot_time_sec = {}
    for r in day1_recs:
        s = r["slot"]
        if s not in slot_time_sec:
            slot_time_sec[s] = ce.parse_hhmm(r["queried_at"][11:16])

    unique_origins = sorted({node_map[(r["corridor_id"], r["direction"])][0] for r in day1_recs})
    tasks = [(u, s, sec) for s, sec in sorted(slot_time_sec.items()) for u in unique_origins]

    t0 = time.perf_counter()
    with ThreadPoolExecutor(max_workers=8) as ex:
        results = list(ex.map(
            lambda args: ce.dijkstra_bpr(indptr, indices, t_free, rho_eff, tidal_eff, int(args[0]), args[2], q_curve, a_calib, max_sec=7200.0),
            tasks,
        ))
    dist_cache = {(u, s): res for (u, s, _), res in zip(tasks, results)}

    # Freeflow
    with ThreadPoolExecutor(max_workers=8) as ex:
        ff_res = list(ex.map(lambda u: ce.dijkstra_static(indptr, indices, t_free, int(u), max_sec=7200.0), unique_origins))
    ff_pred = dict(zip(unique_origins, ff_res))

    ff_apes, ff_errs = [], []
    for k, (u, v) in node_map.items():
        p = float(ff_pred[u][v])
        o = min_obs_dur[k]
        ff_apes.append(abs(p - o) / o)
        ff_errs.append((p - o) / o)

    all_apes, all_errs = [], []
    peak8_apes, peak18_apes, peak175_apes = [], [], []
    by_route = defaultdict(list)
    by_route_err = defaultdict(list)
    for r in day1_recs:
        k = (r["corridor_id"], r["direction"])
        u, v = node_map[k]
        obs = r["driving"]["duration_s"]
        pred = float(dist_cache[(u, r["slot"])][v])
        ape = abs(pred - obs) / obs
        err = (pred - obs) / obs
        all_apes.append(ape)
        all_errs.append(err)
        by_route[k].append(ape)
        by_route_err[k].append(err)
        if r["slot"] == "08:00":
            peak8_apes.append(ape)
        elif r["slot"] == "17:30":
            peak175_apes.append(ape)
        elif r["slot"] == "18:00":
            peak18_apes.append(ape)

    print(
        f"[{label}] ({time.perf_counter()-t0:.1f}s, a={a_calib:.3f})"
        f" | 自由流={statistics.mean(ff_apes)*100:4.1f}%({statistics.mean(ff_errs)*100:+4.1f}%)"
        f" | 全天380点 MAPE={statistics.mean(all_apes)*100:5.2f}% (中位{statistics.median(all_apes)*100:4.1f}%, 偏{statistics.mean(all_errs)*100:+4.1f}%)"
        f" | 早08={statistics.mean(peak8_apes)*100:4.1f}% 晚17:49={statistics.mean(peak175_apes)*100:4.1f}% 晚18={statistics.mean(peak18_apes)*100:4.1f}%"
    )
    if verbose_routes:
        meta = {(r["corridor_id"], r["direction"]): (r["origin_name"], r["dest_name"]) for r in day1_recs}
        for k in sorted(by_route, key=lambda x: statistics.mean(by_route[x]), reverse=True)[:8]:
            u, v = node_map[k]
            o, d = meta[k]
            obs8 = next(r["driving"]["duration_s"] for r in day1_recs if (r["corridor_id"], r["direction"]) == k and r["slot"] == "08:00") / 60
            p8 = float(dist_cache[(u, "08:00")][v]) / 60
            obs18 = next(r["driving"]["duration_s"] for r in day1_recs if (r["corridor_id"], r["direction"]) == k and r["slot"] == "18:00") / 60
            p18 = float(dist_cache[(u, "18:00")][v]) / 60
            print(f"    TOP ERR {k[0]}_{k[1]} {o}->{d}: MAPE={statistics.mean(by_route[k])*100:4.1f}% (偏{statistics.mean(by_route_err[k])*100:+4.1f}%) | 早08 实{obs8:4.1f}/预{p8:4.1f}m | 晚18 实{obs18:4.1f}/预{p18:4.1f}m")
    return statistics.mean(all_apes) * 100


def main():
    recs = load_obs()
    day1_recs = [r for r in recs if r["run_date"] == "2026-12-09" and r["slot"] != "02:00_baseline"]
    min_obs_dur = defaultdict(lambda: 1e9)
    for r in recs:
        k = (r["corridor_id"], r["direction"])
        min_obs_dur[k] = min(min_obs_dur[k], r["driving"]["duration_s"])

    g = np.load(ce.GRAPH_DIR / "shanghai.npz")
    coords = g["coords"]
    indptr = np.ascontiguousarray(g["indptr"], dtype=np.int32)
    indices = np.ascontiguousarray(g["indices"], dtype=np.int32)
    cls = g["cls"]
    t_drive = g["t_drive"].astype(np.float32)
    has_sig = g["has_sig"]
    t_free_orig, edge_len, u_all = ce.upgrade_legacy_npz_in_memory(g, SH_CENTER_WGS)
    t_free_orig = np.ascontiguousarray(t_free_orig, dtype=np.float32)

    # Pre-match nodes
    mlon, mlat = float(np.median(coords[:, 0])), float(np.median(coords[:, 1]))
    cos_lat = math.cos(math.radians(mlat))
    xy_km = np.column_stack([(coords[:, 0] - mlon) * 111.32 * cos_lat, (coords[:, 1] - mlat) * 110.54])
    tree = cKDTree(xy_km)
    node_map = {}
    for r in day1_recs:
        k = (r["corridor_id"], r["direction"])
        if k in node_map:
            continue
        ow = gcj02_to_wgs84(*r["origin_gcj"])
        dw = gcj02_to_wgs84(*r["dest_gcj"])
        _, u = tree.query([(ow[0] - mlon) * 111.32 * cos_lat, (ow[1] - mlat) * 110.54])
        _, v = tree.query([(dw[0] - mlon) * 111.32 * cos_lat, (dw[1] - mlat) * 110.54])
        node_map[k] = (int(u), int(v))

    # Diurnal curve: Beijing shape scaled to Shanghai 18:00=1.71 (strictly no Shanghai curve overfitting)
    bj_norm = (ce.DIURNAL_DELAY_BEIJING - 1.0) / (ce.DIURNAL_DELAY_BEIJING.max() - 1.0)
    d_curve_bj = 1.0 + bj_norm * (1.71 - 1.0)

    # Also Shanghai empirical curve vs Day2 03:00 (median 18:00=1.63, peak 17:49=1.74)
    day1_by_h = defaultdict(list)
    day2_03 = {(r["corridor_id"], r["direction"]): r["driving"]["duration_s"] for r in recs if r["run_date"] == "2026-12-10" and r["slot"] == "03:00"}
    for r in day1_recs:
        h = round(ce.parse_hhmm(r["queried_at"][11:16]) / 3600.0, 2)
        k = (r["corridor_id"], r["direction"])
        day1_by_h[h].append(r["driving"]["duration_s"] / day2_03[k])
    obs_h = [0.0, 1.0, 2.0] + sorted(day1_by_h.keys()) + [24.0]
    obs_d = [1.0, 1.0, 1.0] + [statistics.median(day1_by_h[h]) for h in sorted(day1_by_h.keys())] + [1.0]
    d_curve_sh = np.interp(ce.DIURNAL_HOURS, obs_h, obs_d)

    print("=== STEP 0: BASELINE (原版参数, L=3.0, alpha=0.12) ===")
    rho, tid, nrho, _, _ = build_custom_bpr_fields(coords, indptr, indices, cls, edge_len, u_all, 3.0, 0.12)
    eval_fast("0-Baseline (BJ curve, 1.71)", day1_recs, min_obs_dur, node_map, indptr, indices, t_free_orig, rho, tid, nrho, d_curve_bj, 1.71)

    print("\n=== STEP 1: LEVER 1 — 自由流物理修正（平面交叉口自动补灯 + 地面巡航校准）===")
    n_inter, merged_sig = detect_surface_intersections(coords, u_all, indices, cls, has_sig)
    print(f"  自动识别地面干道平面交叉口: {n_inter:,} 个 (原 OSM 红绿灯仅 4,971 个)")
    # Test different signal delay / surface speed scales
    for sig_s, surf_mul, tag in [
        (10.0, 1.00, "1a-仅自动补灯(10s)"),
        (8.0,  1.00, "1b-自动补灯(8s)"),
        (10.0, 1.15, "1c-补灯10s + 地面耗时×1.15"),
        (8.0,  1.20, "1d-补灯8s + 地面耗时×1.20"),
        (0.0,  1.25, "1e-原灯10s + 地面耗时×1.25"),
    ]:
        is_surf = cls >= 4
        if sig_s > 0:
            tf = np.where(is_surf, t_drive * surf_mul, t_drive) + merged_sig * sig_s
        else:
            tf = np.where(is_surf, t_drive * surf_mul, t_drive) + has_sig * 10.0
        tf = np.ascontiguousarray(tf, dtype=np.float32)
        eval_fast(tag, day1_recs, min_obs_dur, node_map, indptr, indices, tf, rho, tid, nrho, d_curve_bj, 1.71)

    # Pick best freeflow: test 1b (auto-signal 8s) and 1a (auto-signal 10s) with Lever 2 & 3
    tf_best = np.ascontiguousarray(t_drive + merged_sig * 10.0, dtype=np.float32)
    print("\n=== STEP 2: LEVER 1 + LEVER 2 (潮汐强度 BPR_ALPHA 扫描, L=3.0) ===")
    for alpha in [0.12, 0.18, 0.22, 0.26]:
        rho, tid, nrho, _, _ = build_custom_bpr_fields(coords, indptr, indices, cls, edge_len, u_all, 3.0, alpha)
        eval_fast(f"2-补灯10s + alpha={alpha:.2f}", day1_recs, min_obs_dur, node_map, indptr, indices, tf_best, rho, tid, nrho, d_curve_bj, 1.71)

    print("\n=== STEP 3: LEVER 1 + 2 + 3 (空间带宽 BPR_L_KM 扫描, alpha=0.22) ===")
    for L_km in [3.0, 4.5, 6.0, 8.0]:
        rho, tid, nrho, _, _ = build_custom_bpr_fields(coords, indptr, indices, cls, edge_len, u_all, L_km, 0.22)
        eval_fast(f"3-补灯10s + alpha=0.22 + L={L_km:.1f}km (BJ curve)", day1_recs, min_obs_dur, node_map, indptr, indices, tf_best, rho, tid, nrho, d_curve_bj, 1.71)

    print("\n=== STEP 4: 最终组合 + 上海实测分时曲线 (target_1800=1.63) ===")
    for L_km, alpha, sig_s, surf_mul in [
        (6.0, 0.22, 10.0, 1.00),
        (6.0, 0.22, 8.0,  1.15),
        (8.0, 0.22, 10.0, 1.00),
    ]:
        is_surf = cls >= 4
        tf = np.ascontiguousarray(np.where(is_surf, t_drive * surf_mul, t_drive) + merged_sig * sig_s, dtype=np.float32)
        rho, tid, nrho, _, _ = build_custom_bpr_fields(coords, indptr, indices, cls, edge_len, u_all, L_km, alpha)
        eval_fast(f"4-L={L_km},a={alpha},sig={sig_s},surf={surf_mul} (SH curve 1.63)", day1_recs, min_obs_dur, node_map, indptr, indices, tf, rho, tid, nrho, d_curve_sh, 1.63, verbose_routes=(L_km == 6.0 and surf_mul == 1.00))


if __name__ == "__main__":
    main()
