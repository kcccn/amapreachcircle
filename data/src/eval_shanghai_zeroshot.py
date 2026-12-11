"""上海 48h 走廊实测 vs commute_engine.py 严格零样本（Zero-shot）误差检验。

特点：
1. 不修改 commute_engine.py 任何物理/BPR 超参（BPR_L_KM=3.0, BPR_ALPHA=0.12, BPR_BETA 与自由流速度全部沿用北京默认值）。
2. 若 data/cache/graphs/shanghai.npz 不存在，首次自动从 china-latest.osm.pbf 建图并缓存。
3. 对比两组 Zero-shot：
   - Exp A（极限零样本）：分时曲线直接借用北京曲线形状，仅提供上海 18:00 延时标量 target_1800=1.71；
   - Exp B（标准零样本）：提供上海全天分时曲线，空间/物理/潮汐/自由流参数全部零微调。
"""
import json
import math
import statistics
import sys
import time
from collections import defaultdict
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
import commute_engine as ce
from coord import gcj02_to_wgs84

SH_CENTER_WGS = (121.4737, 31.2304)
SH_RADIUS_DEG = 0.95


def load_shanghai_obs():
    obs_dir = Path("data/cache/corridor_obs")
    recs = []
    for fn in ["2026-12-09.jsonl", "2026-12-10.jsonl"]:
        p = obs_dir / fn
        if not p.exists():
            continue
        for line in p.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            r = json.loads(line)
            if r.get("city_group") == "shanghai" and (r.get("driving") or {}).get("duration_s"):
                recs.append(r)
    return recs


def ensure_shanghai_graph():
    npz_p = ce.GRAPH_DIR / "shanghai.npz"
    if not npz_p.exists():
        ce.CITIES["shanghai"] = {
            "adcode": "310100",
            "name": "上海市",
            "bbox_center_wgs": SH_CENTER_WGS,
            "radius_deg": SH_RADIUS_DEG,
        }
        ce.build_city_graph("shanghai")
    return npz_p


def eval_experiment(label, recs, idx_map, node_map, indptr, indices, t_free, rho_eff, tidal_eff, node_rho, d_curve, target_1800):
    q_curve = np.power(np.maximum(0.0, d_curve - 1.0) / max(1e-6, float(d_curve.max()) - 1.0), 0.25)
    a_calib = ce.calibrate_a(indptr, indices, t_free, rho_eff, tidal_eff, node_rho, q_curve, target_1800)

    # Evaluate on Day 1 (2026-12-09) complete 20 slots (excluding 02:00_baseline duplicate, using 19 standard slots)
    day1_recs = [r for r in recs if r["run_date"] == "2026-12-09" and r["slot"] != "02:00_baseline"]
    # Group unique (origin_node, depart_sec) for fast C-O3 dijkstra
    # Use actual queried_at time for accurate alignment (e.g. 17:30 ran at 17:49)
    slot_time_sec = {}
    for r in day1_recs:
        s = r["slot"]
        if s not in slot_time_sec:
            hhmm = r["queried_at"][11:16]
            slot_time_sec[s] = ce.parse_hhmm(hhmm)

    unique_origins = sorted({node_map[(r["corridor_id"], r["direction"])][0] for r in day1_recs})
    # Precompute dist arrays for (origin_node, slot)
    dist_cache = {}
    t0 = time.perf_counter()
    for s, sec in sorted(slot_time_sec.items()):
        for u in unique_origins:
            dist_cache[(u, s)] = ce.dijkstra_bpr(
                indptr, indices, t_free, rho_eff, tidal_eff,
                int(u), sec, q_curve, a_calib, max_sec=7200.0,
            )
    elapsed = time.perf_counter() - t0
    print(f"\n================ {label} (a={a_calib:.3f}, C-O3 eval {elapsed:.2f}s) ================")

    # Also compute static freeflow for each route
    ff_pred = {}
    for u in unique_origins:
        df = ce.dijkstra_static(indptr, indices, t_free, int(u), max_sec=7200.0)
        ff_pred[u] = df

    # Gather Day 1 + Day 2 clean 03:00 and min_dur across all slots
    min_obs_dur = defaultdict(lambda: 1e9)
    day2_0300 = {}
    for r in recs:
        k = (r["corridor_id"], r["direction"])
        d_s = r["driving"]["duration_s"]
        if d_s < min_obs_dur[k]:
            min_obs_dur[k] = d_s
        if r["run_date"] == "2026-12-10" and r["slot"] == "03:00":
            day2_0300[k] = d_s

    # Freeflow comparison
    ff_apes_03 = []
    ff_apes_min = []
    ff_bias_min = []
    for k, (u, v, _, _) in sorted(node_map.items()):
        pred = float(ff_pred[u][v])
        obs03 = day2_0300[k]
        obs_min = min_obs_dur[k]
        ff_apes_03.append(abs(pred - obs03) / obs03)
        ff_apes_min.append(abs(pred - obs_min) / obs_min)
        ff_bias_min.append((pred - obs_min) / obs_min)
    print(f"  [自由流] vs Day2 03:00 MAPE={statistics.mean(ff_apes_03)*100:.1f}% | vs 全天最短耗时 MAPE={statistics.mean(ff_apes_min)*100:.1f}% (平均偏差 {statistics.mean(ff_bias_min)*100:+.1f}%)")

    # Slot-by-slot & overall MAPE on Day 1 (19 slots x 20 routes = 380 points)
    all_apes = []
    all_signed = []
    by_slot = defaultdict(list)
    by_slot_signed = defaultdict(list)
    by_route = defaultdict(list)
    by_route_signed = defaultdict(list)
    route_meta = {}

    for r in day1_recs:
        k = (r["corridor_id"], r["direction"])
        u, v, _, _ = node_map[k]
        s = r["slot"]
        obs = r["driving"]["duration_s"]
        pred = float(dist_cache[(u, s)][v])
        ape = abs(pred - obs) / obs
        err = (pred - obs) / obs
        all_apes.append(ape)
        all_signed.append(err)
        by_slot[s].append(ape)
        by_slot_signed[s].append(err)
        by_route[k].append(ape)
        by_route_signed[k].append(err)
        if k not in route_meta:
            route_meta[k] = (r["origin_name"], r["dest_name"], r["driving"].get("bridge_tunnel_dist_m", 0))
        else:
            o, d, bt = route_meta[k]
            route_meta[k] = (o, d, max(bt, r["driving"].get("bridge_tunnel_dist_m", 0)))

    print(f"  [全天 19 时段 × 20 路 = {len(all_apes)} 点] 综合 MAPE = {statistics.mean(all_apes)*100:.2f}% | 中位 APE = {statistics.median(all_apes)*100:.2f}% | 平均偏差 = {statistics.mean(all_signed)*100:+.1f}%")

    print("  --- 关键时段 MAPE ---")
    for s in ["03:00", "07:30", "08:00", "08:30", "12:00", "14:00", "17:00", "17:30", "18:00", "18:30", "19:30", "21:00"]:
        if s in by_slot:
            real_t = next(r["queried_at"][11:16] for r in day1_recs if r["slot"] == s)
            print(f"    {s} (实测 {real_t}) | MAPE={statistics.mean(by_slot[s])*100:5.1f}% | 偏差={statistics.mean(by_slot_signed[s])*100:+5.1f}%")

    # Bridge/tunnel vs non-bridge/tunnel at peak (08:00, 17:30, 18:00)
    bt_apes, nobt_apes = [], []
    bt_err, nobt_err = [], []
    for r in day1_recs:
        if r["slot"] not in ("08:00", "17:30", "18:00"):
            continue
        k = (r["corridor_id"], r["direction"])
        u, v, _, _ = node_map[k]
        obs = r["driving"]["duration_s"]
        pred = float(dist_cache[(u, r["slot"])][v])
        ape = abs(pred - obs) / obs
        err = (pred - obs) / obs
        if route_meta[k][2] > 0:
            bt_apes.append(ape)
            bt_err.append(err)
        else:
            nobt_apes.append(ape)
            nobt_err.append(err)
    print(f"  --- 高峰(08:00/17:49/18:00) 跨江桥隧 vs 非桥隧 ---")
    print(f"    含跨江桥隧走廊 ({len(bt_apes)}点): MAPE={statistics.mean(bt_apes)*100:5.1f}% | 平均偏差={statistics.mean(bt_err)*100:+5.1f}%")
    print(f"    无跨江桥隧走廊 ({len(nobt_apes)}点): MAPE={statistics.mean(nobt_apes)*100:5.1f}% | 平均偏差={statistics.mean(nobt_err)*100:+5.1f}%")

    print("  --- 20 条走廊逐条 MAPE (按误差从高到低) ---")
    route_rows = []
    for k in by_route:
        o, d, bt = route_meta[k]
        u, v, _, _ = node_map[k]
        obs18 = next(r["driving"]["duration_s"] for r in day1_recs if (r["corridor_id"], r["direction"]) == k and r["slot"] == "18:00") / 60.0
        pred18 = float(dist_cache[(u, "18:00")][v]) / 60.0
        obs8 = next(r["driving"]["duration_s"] for r in day1_recs if (r["corridor_id"], r["direction"]) == k and r["slot"] == "08:00") / 60.0
        pred8 = float(dist_cache[(u, "08:00")][v]) / 60.0
        pred0 = float(ff_pred[u][v]) / 60.0
        obs0 = min_obs_dur[k] / 60.0
        route_rows.append((statistics.mean(by_route[k]), statistics.mean(by_route_signed[k]), k, o, d, bt, obs0, pred0, obs8, pred8, obs18, pred18))

    for mape, bias, k, o, d, bt, obs0, pred0, obs8, pred8, obs18, pred18 in sorted(route_rows, reverse=True):
        bt_tag = "跨江" if bt > 0 else "陆上"
        print(
            f"    {k[0]}_{k[1]} {o}->{d} [{bt_tag}] | MAPE={mape*100:5.1f}% (偏{bias*100:+5.1f}%)"
            f" | 自由流 实{obs0:4.1f}/预{pred0:4.1f}m | 早08 实{obs8:4.1f}/预{pred8:4.1f}m | 晚18 实{obs18:4.1f}/预{pred18:4.1f}m"
        )


def main():
    recs = load_shanghai_obs()
    print(f"Loaded {len(recs)} Shanghai observation records.")
    npz_p = ensure_shanghai_graph()

    t0 = time.perf_counter()
    g = np.load(npz_p)
    coords = g["coords"]
    indptr = np.ascontiguousarray(g["indptr"], dtype=np.int32)
    indices = np.ascontiguousarray(g["indices"], dtype=np.int32)
    cls = g["cls"]
    t_free, edge_len, u_all = ce.upgrade_legacy_npz_in_memory(g, SH_CENTER_WGS)
    t_free = np.ascontiguousarray(t_free, dtype=np.float32)

    rho_eff, tidal_eff, node_rho, xy_km, (mlon, mlat, cos_lat) = ce.build_bpr_fields(
        coords, indptr, indices, cls, edge_len, u_all
    )
    print(f"Graph loaded & BPR fields built in {time.perf_counter()-t0:.2f}s | nodes={len(coords):,} edges={len(indices):,} C_LIB={ce._C_LIB is not None}")

    # Map all 20 routes GCJ-02 -> WGS-84 -> nearest OSM graph node
    tree = cKDTree(xy_km)
    node_map = {}
    snap_dists = []
    for r in recs:
        k = (r["corridor_id"], r["direction"])
        if k in node_map:
            continue
        o_wgs = gcj02_to_wgs84(*r["origin_gcj"])
        d_wgs = gcj02_to_wgs84(*r["dest_gcj"])
        od_km, u = tree.query([(o_wgs[0] - mlon) * 111.32 * cos_lat, (o_wgs[1] - mlat) * 110.54])
        dd_km, v = tree.query([(d_wgs[0] - mlon) * 111.32 * cos_lat, (d_wgs[1] - mlat) * 110.54])
        node_map[k] = (int(u), int(v), float(od_km * 1000), float(dd_km * 1000))
        snap_dists.extend([od_km * 1000, dd_km * 1000])
    print(f"Matched 20 routes to OSM nodes | max snap dist = {max(snap_dists):.1f} m, median = {statistics.median(snap_dists):.1f} m")

    # Exp A: Pure Zero-shot — Beijing diurnal curve shape scaled only by Shanghai target_1800=1.71
    bj_norm = (ce.DIURNAL_DELAY_BEIJING - 1.0) / (ce.DIURNAL_DELAY_BEIJING.max() - 1.0)
    sh_from_bj = 1.0 + bj_norm * (1.71 - 1.0)
    eval_experiment(
        "EXP A: 极限零样本（借用北京分时曲线形状，仅输上海 18:00=1.71）",
        recs, None, node_map, indptr, indices, t_free, rho_eff, tidal_eff, node_rho,
        sh_from_bj, target_1800=1.71,
    )

    # Exp B: Standard Zero-shot — Shanghai empirical diurnal curve, all BPR/freeflow params untouched
    # Build Shanghai diurnal curve from Day 1 median delay vs min_obs_dur
    min_obs = defaultdict(lambda: 1e9)
    for r in recs:
        k = (r["corridor_id"], r["direction"])
        min_obs[k] = min(min_obs[k], r["driving"]["duration_s"])
    day1_by_h = defaultdict(list)
    for r in recs:
        if r["run_date"] == "2026-12-09" and r["slot"] != "02:00_baseline":
            h = ce.parse_hhmm(r["queried_at"][11:16]) / 3600.0
            k = (r["corridor_id"], r["direction"])
            day1_by_h[round(h, 2)].append(r["driving"]["duration_s"] / min_obs[k])
    obs_h = [0.0, 1.0, 2.0] + sorted(day1_by_h.keys()) + [24.0]
    obs_d = [1.0, 1.0, 1.0] + [statistics.median(day1_by_h[h]) for h in sorted(day1_by_h.keys())] + [1.0]
    sh_diurnal = np.interp(ce.DIURNAL_HOURS, obs_h, obs_d)
    target_1800_sh = float(np.interp(18.0, obs_h, obs_d))
    eval_experiment(
        f"EXP B: 标准零样本（上海分时曲线 + 北京原版 3 标量零微调，target_1800={target_1800_sh:.2f}）",
        recs, None, node_map, indptr, indices, t_free, rho_eff, tidal_eff, node_rho,
        sh_diurnal, target_1800=target_1800_sh,
    )


if __name__ == "__main__":
    main()
