"""全新解耦评测框架 v2（采纳 Claude 评审建议）：
1. 计算 Day1 vs Day2 同一时段的日间自然噪声底（Noise Floor）
2. 以平峰基准 t_ref = min(10:30, 14:00) 解耦：
   - 平峰/自由流绝对耗时误差 (t_ref)
   - 纯拥堵倍率误差 (t(tau)/t_ref)
3. 方向不对称潮汐检验：log(t_AB / t_BA) 在 08:00 & 18:00 的相关系数与 MAE
4. 按走廊距离分档（<15km / 15-30km / >30km）分别汇报误差
"""
import math
import statistics
import sys
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, r"C:\Users\86189\.gemini\antigravity\brain\4f3148fb-d6c3-49ee-8e44-b5290d49cf5d\scratch")
import commute_engine as ce
from coord import gcj02_to_wgs84
from tune_shanghai_ablation import load_obs, detect_surface_intersections
from test_gamma import build_fields_gamma, safe_calibrate_a


def compute_noise_floor(recs):
    by_ds = {}
    for r in recs:
        by_ds[(r["run_date"], r["slot"], r["corridor_id"], r["direction"])] = r["driving"]["duration_s"]
    overlap_slots = ["03:00", "07:00", "07:30", "08:00", "08:30", "09:00", "09:30", "14:00", "16:00", "19:30"]
    cids = sorted({r["corridor_id"] for r in recs})
    all_diffs = []
    peak_diffs = []
    print("=== 1. 上海两天日间自然噪声底 (2026-12-09 vs 2026-12-10) ===")
    for s in overlap_slots:
        s_diffs = []
        for cid in cids:
            for d in ("ab", "ba"):
                t1 = by_ds.get(("2026-12-09", s, cid, d))
                t2 = by_ds.get(("2026-12-10", s, cid, d))
                if t1 and t2:
                    diff = abs(t1 - t2) / (0.5 * (t1 + t2))
                    s_diffs.append(diff)
                    all_diffs.append(diff)
                    if s in ("07:30", "08:00", "08:30", "09:00"):
                        peak_diffs.append(diff)
        print(f"  {s:5s} | 两天平均差异={statistics.mean(s_diffs)*100:4.1f}% | 中位差异={statistics.median(s_diffs)*100:4.1f}% | 最大={max(s_diffs)*100:4.1f}%")
    print(f"  >> 综合噪声底(10重叠时段, 200对): 均值={statistics.mean(all_diffs)*100:.2f}% | 中位={statistics.median(all_diffs)*100:.2f}% | 早高峰噪声底={statistics.mean(peak_diffs)*100:.2f}%\n")


def eval_model_v2(label, day1_recs, node_map, dist_km_map, indptr, indices, t_free, rho, tid, nrho, q_curve, target_1800):
    a_cal, _ = safe_calibrate_a(indptr, indices, t_free, rho, tid, nrho, q_curve, target_1800)
    slot_time = {r["slot"]: ce.parse_hhmm(r["queried_at"][11:16]) for r in day1_recs}
    origins = sorted({u for u, _ in node_map.values()})
    tasks = [(u, s, sec) for s, sec in sorted(slot_time.items()) for u in origins]
    with ThreadPoolExecutor(max_workers=8) as ex:
        res = list(ex.map(lambda x: ce.dijkstra_bpr(indptr, indices, t_free, rho, tid, int(x[0]), x[2], q_curve, a_cal, max_sec=7200.0), tasks))
    dcache = {(u, s): r for (u, s, _), r in zip(tasks, res)}

    obs_idx = {(r["corridor_id"], r["direction"], r["slot"]): r["driving"]["duration_s"] for r in day1_recs}
    keys = sorted(node_map.keys())

    # t_ref = min(10:30, 14:00) for both obs and pred
    obs_ref, pred_ref = {}, {}
    ref_apes, ref_errs = [], []
    for k in keys:
        u, v = node_map[k]
        o_r = min(obs_idx[(k[0], k[1], "10:30")], obs_idx[(k[0], k[1], "14:00")])
        p_r = min(float(dcache[(u, "10:30")][v]), float(dcache[(u, "14:00")][v]))
        obs_ref[k], pred_ref[k] = o_r, p_r
        ref_apes.append(abs(p_r - o_r) / o_r)
        ref_errs.append((p_r - o_r) / o_r)

    # Pure congestion ratio error across all daytime/evening slots (excluding 03:00 nighttime maintenance)
    day_slots = [s for s in sorted(slot_time.keys()) if s != "03:00"]
    ratio_apes, ratio_errs = [], []
    peak_ratio_apes, peak_ratio_errs = [], []
    by_dist_bin = defaultdict(list)

    for k in keys:
        u, v = node_map[k]
        dkm = dist_km_map[k]
        dbin = "<15km" if dkm < 15 else ("15-30km" if dkm <= 30 else ">30km")
        for s in day_slots:
            o_rat = obs_idx[(k[0], k[1], s)] / obs_ref[k]
            p_rat = float(dcache[(u, s)][v]) / pred_ref[k]
            ape = abs(p_rat - o_rat) / o_rat
            err = (p_rat - o_rat) / o_rat
            ratio_apes.append(ape)
            ratio_errs.append(err)
            by_dist_bin[dbin].append(ape)
            if s in ("08:00", "17:30", "18:00"):
                peak_ratio_apes.append(ape)
                peak_ratio_errs.append(err)

    # Directional asymmetry log(t_AB / t_BA) at 08:00 & 18:00
    cids = sorted({k[0] for k in keys})
    asym_summary = {}
    for s in ("08:00", "18:00"):
        obs_log, pred_log = [], []
        for cid in cids:
            u_ab, v_ab = node_map[(cid, "ab")]
            u_ba, v_ba = node_map[(cid, "ba")]
            o_ab, o_ba = obs_idx[(cid, "ab", s)], obs_idx[(cid, "ba", s)]
            p_ab, p_ba = float(dcache[(u_ab, s)][v_ab]), float(dcache[(u_ba, s)][v_ba])
            obs_log.append(math.log(o_ab / o_ba))
            pred_log.append(math.log(p_ab / p_ba))
        r_corr = float(np.corrcoef(obs_log, pred_log)[0, 1])
        mae = float(np.mean(np.abs(np.array(pred_log) - np.array(obs_log))))
        asym_summary[s] = (r_corr, mae)

    print(f"=== {label} (a={a_cal:.3f}) ===")
    print(f"  [1] 平峰基准 t_ref=min(10:30,14:00) 误差: MAPE={statistics.mean(ref_apes)*100:5.2f}% | 中位={statistics.median(ref_apes)*100:4.1f}% | 偏差={statistics.mean(ref_errs)*100:+5.1f}%")
    print(f"  [2] 纯拥堵倍率 t(τ)/t_ref 全天(18时段×20路): MAPE={statistics.mean(ratio_apes)*100:5.2f}% | 中位={statistics.median(ratio_apes)*100:4.1f}% | 偏差={statistics.mean(ratio_errs)*100:+5.1f}%")
    print(f"  [3] 纯拥堵倍率 高峰(08:00/17:49/18:00):      MAPE={statistics.mean(peak_ratio_apes)*100:5.2f}% | 中位={statistics.median(peak_ratio_apes)*100:4.1f}% | 偏差={statistics.mean(peak_ratio_errs)*100:+5.1f}%")
    print(f"  [4] 方向不对称 log(t_AB/t_BA): 早08 r={asym_summary['08:00'][0]:+.2f} (MAE={asym_summary['08:00'][1]:.2f}) | 晚18 r={asym_summary['18:00'][0]:+.2f} (MAE={asym_summary['18:00'][1]:.2f})")
    print(
        f"  [5] 按距离分档(纯拥堵倍率 MAPE): "
        f"<15km={statistics.mean(by_dist_bin['<15km'])*100:.1f}% | "
        f"15-30km={statistics.mean(by_dist_bin['15-30km'])*100:.1f}% | "
        f">30km={statistics.mean(by_dist_bin['>30km'])*100:.1f}%\n"
    )


def main():
    recs = load_obs()
    compute_noise_floor(recs)

    day1_recs = [r for r in recs if r["run_date"] == "2026-12-09" and r["slot"] != "02:00_baseline"]
    day2_03 = {(r["corridor_id"], r["direction"]): r["driving"]["duration_s"] for r in recs if r["run_date"] == "2026-12-10" and r["slot"] == "03:00"}

    g = np.load(ce.GRAPH_DIR / "shanghai.npz")
    coords, indptr, indices, cls = g["coords"], np.ascontiguousarray(g["indptr"], dtype=np.int32), np.ascontiguousarray(g["indices"], dtype=np.int32), g["cls"]
    t_drive, has_sig = g["t_drive"].astype(np.float32), g["has_sig"]
    t_free_orig, edge_len, u_all = ce.upgrade_legacy_npz_in_memory(g, (121.4737, 31.2304))

    _, merged_sig = detect_surface_intersections(coords, u_all, indices, cls, has_sig)
    tf_v5 = np.ascontiguousarray(np.where(cls >= 4, t_drive * 1.15, t_drive) + merged_sig * 10.0, dtype=np.float32)

    rho_v4, tid_v4, nrho_v4, xy_km, (mlon, mlat, cos_lat) = build_fields_gamma(coords, indptr, indices, cls, edge_len, u_all, 3.0, 0.12, 1.00)
    rho_v5, tid_v5, nrho_v5, _, _ = build_fields_gamma(coords, indptr, indices, cls, edge_len, u_all, 3.0, 0.08, 0.35)

    tree = cKDTree(xy_km)
    node_map, dist_km_map = {}, {}
    for r in day1_recs:
        k = (r["corridor_id"], r["direction"])
        if k not in node_map:
            ow, dw = gcj02_to_wgs84(*r["origin_gcj"]), gcj02_to_wgs84(*r["dest_gcj"])
            _, u = tree.query([(ow[0] - mlon) * 111.32 * cos_lat, (ow[1] - mlat) * 110.54])
            _, v = tree.query([(dw[0] - mlon) * 111.32 * cos_lat, (dw[1] - mlat) * 110.54])
            node_map[k] = (int(u), int(v))
            dist_km_map[k] = r["driving"]["distance_m"] / 1000.0

    day1_by_h = defaultdict(list)
    for r in day1_recs:
        h = round(ce.parse_hhmm(r["queried_at"][11:16]) / 3600.0, 2)
        day1_by_h[h].append(r["driving"]["duration_s"] / day2_03[(r["corridor_id"], r["direction"])])
    obs_h = [0.0, 1.0, 2.0] + sorted(day1_by_h.keys()) + [24.0]
    obs_d = [1.0, 1.0, 1.0] + [statistics.median(day1_by_h[h]) for h in sorted(day1_by_h.keys())] + [1.0]
    d_curve = np.interp(ce.DIURNAL_HOURS, obs_h, obs_d)
    q_curve = np.power(np.maximum(0.0, d_curve - 1.0) / max(1e-6, float(d_curve.max()) - 1.0), 0.25)

    eval_model_v2("原版 v4 (rho^4, 原自由流, alpha=0.12)", day1_recs, node_map, dist_km_map, indptr, indices, t_free_orig, rho_v4, tid_v4, nrho_v4, q_curve, 1.63)
    eval_model_v2("升级版 v5 候选 (补灯+地面1.15, rho^1.4, alpha=0.08)", day1_recs, node_map, dist_km_map, indptr, indices, tf_v5, rho_v5, tid_v5, nrho_v5, q_curve, 1.63)


if __name__ == "__main__":
    main()
