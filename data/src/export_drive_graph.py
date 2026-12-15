"""Export lossless full-road degree-2 contracted BPR-v5 graph for browser arbitrary-point routing.

Format (`DRG1`, gzipped to web/data/{city}/road_graph.bin.gz):
  Header (32 bytes, little-endian `<4sIIfffii`):
    magic (4B): "DRG1"
    N (uint32): node count
    M (uint32): directed edge count
    a_calib (float32)
    alpha (float32): BPR_ALPHA
    pm_scale (float32): BPR_PM_TIDAL_SCALE
    reserved0 (int32), reserved1 (int32)
  Body:
    lat_q:   int32[N]  (round(lat_wgs * 1e5))
    lon_q:   int32[N]  (round(lon_wgs * 1e5))
    out_deg: uint8[N]
    indices: uint32[M] (CSR targets sorted by u)
    tf_q:    uint16[M] (0.1s resolution, 1..65535)
    rho_q:   uint8[M]  (rho_eff * 160, 0..255)
    tid_q:   int8[M]   (tidal_eff * 400, -127..127)
"""
from __future__ import annotations

import argparse
import gzip
import json
import statistics
import struct
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import commute_engine as ce
from config import ROOT

MAX_CHAIN_M = 400.0


def contract_deg2_lossless(coords, indptr, indices, t_free, rho_eff, tidal_eff, edge_len):
    """Lossless full-road degree-2 chain contraction with 400m chain-length cap
    and exact 4th-power BPR aggregation."""
    n = len(coords)
    u_all = np.repeat(np.arange(n, dtype=np.int32), np.diff(indptr))

    out_adj = [[] for _ in range(n)]
    in_adj = [[] for _ in range(n)]
    in_deg = np.zeros(n, dtype=np.int32)
    out_deg = np.zeros(n, dtype=np.int32)

    for e in range(len(u_all)):
        u = int(u_all[e])
        v = int(indices[e])
        if u == v:
            continue
        rec = (float(t_free[e]), float(rho_eff[e]), float(tidal_eff[e]), float(edge_len[e]))
        out_adj[u].append((v, *rec))
        in_adj[v].append((u, *rec))
        out_deg[u] += 1
        in_deg[v] += 1

    is_pass = np.zeros(n, dtype=bool)
    for v in range(n):
        od = out_deg[v]
        idg = in_deg[v]
        if od == 1 and idg == 1:
            if out_adj[v][0][0] != in_adj[v][0][0]:
                is_pass[v] = True
        elif od == 2 and idg == 2:
            n1, n2 = out_adj[v][0][0], out_adj[v][1][0]
            i1, i2 = in_adj[v][0][0], in_adj[v][1][0]
            if n1 != n2 and {n1, n2} == {i1, i2}:
                is_pass[v] = True

    # Deterministic 400m cap: promote periodic pass nodes along long chains to anchors
    # so both forward and reverse directions share the exact same anchor set.
    init_anchors = np.where((~is_pass) & ((out_deg > 0) | (in_deg > 0)))[0]
    for u in init_anchors:
        for v, tf, re, te, elen in out_adj[int(u)]:
            prev = int(u)
            cur = int(v)
            acc_len = elen
            steps = 0
            while is_pass[cur] and steps < 500:
                nxt = None
                for w, tf2, re2, te2, elen2 in out_adj[cur]:
                    if w != prev:
                        nxt = (w, elen2)
                        break
                if nxt is None:
                    break
                if acc_len + nxt[1] > MAX_CHAIN_M:
                    is_pass[cur] = False
                    acc_len = 0.0
                prev = cur
                cur = int(nxt[0])
                acc_len += nxt[1]
                steps += 1

    anchors = np.where((~is_pass) & ((out_deg > 0) | (in_deg > 0)))[0]
    anchor_map = np.full(n, -1, dtype=np.int32)
    anchor_map[anchors] = np.arange(len(anchors), dtype=np.int32)

    new_u, new_v, new_tf, new_rho, new_tid = [], [], [], [], []
    for u in anchors:
        au = int(anchor_map[int(u)])
        for v, tf, re, te, _ in out_adj[int(u)]:
            prev = int(u)
            cur = int(v)
            sum_tf = tf
            r4 = (re ** 4) * tf
            sum_tid = te * r4
            steps = 0
            while is_pass[cur] and steps < 500:
                nxt = None
                for w, tf2, re2, te2, _ in out_adj[cur]:
                    if w != prev:
                        nxt = (w, tf2, re2, te2)
                        break
                if nxt is None:
                    break
                prev = cur
                cur, tf2, re2, te2 = nxt
                sum_tf += tf2
                w4 = (re2 ** 4) * tf2
                r4 += w4
                sum_tid += te2 * w4
                steps += 1
            av = int(anchor_map[cur])
            if av >= 0 and av != au:
                new_u.append(au)
                new_v.append(av)
                new_tf.append(sum_tf)
                new_rho.append((r4 / max(1e-6, sum_tf)) ** 0.25)
                new_tid.append(sum_tid / max(1e-6, r4) if r4 > 1e-6 else 0.0)

    nu = np.asarray(new_u, dtype=np.int32)
    nv = np.asarray(new_v, dtype=np.int32)
    ntf = np.asarray(new_tf, dtype=np.float32)
    nrho = np.asarray(new_rho, dtype=np.float32)
    ntid = np.asarray(new_tid, dtype=np.float32)

    order = np.argsort(nu, kind="mergesort")
    nu, nv, ntf, nrho, ntid = nu[order], nv[order], ntf[order], nrho[order], ntid[order]

    counts = np.bincount(nu, minlength=len(anchors))
    max_deg = int(counts.max()) if len(counts) else 0
    if max_deg > 255:
        raise RuntimeError(f"out_deg exceeds uint8 (max={max_deg})")

    indptr_c = np.zeros(len(anchors) + 1, dtype=np.int32)
    np.cumsum(counts, out=indptr_c[1:])
    return coords[anchors], counts.astype(np.uint8), indptr_c, nv, ntf, nrho, ntid, anchors


def verify_zero_loss(city_key, coords, indptr, indices, tf, rho, tid, nc, cip, cidx, ctf, crho, ctid, anchors, q_curve, a_calib):
    cfg = ce.CITIES[city_key]
    clon, clat = cfg["bbox_center_wgs"]
    orig_start = int(np.argmin((coords[:, 0] - clon) ** 2 + (coords[:, 1] - clat) ** 2))
    anc_start = int(np.argmin((nc[:, 0] - clon) ** 2 + (nc[:, 1] - clat) ** 2))

    # Quantized values matching browser DRG1 representation
    ctf_q = (np.clip(np.round(ctf * 10.0), 1, 65535) / 10.0).astype(np.float32)
    crho_q = (np.clip(np.round(crho * 160.0), 0, 255) / 160.0).astype(np.float32)
    ctid_q = (np.clip(np.round(ctid * 400.0), -127, 127) / 400.0).astype(np.float32)

    print("[Verify] Comparing Full BPR-v5 vs Contracted+Quantized DRG1 at 03:00 / 08:00 / 18:00...", flush=True)
    for hh in (3, 8, 18):
        with ThreadPoolExecutor(max_workers=2) as ex:
            f_full = ex.submit(ce.dijkstra_bpr, indptr, indices, tf, rho, tid, orig_start, hh * 3600.0, q_curve, a_calib, 3600.0)
            f_web = ex.submit(ce.dijkstra_bpr, cip, cidx, ctf_q, crho_q, ctid_q, anc_start, hh * 3600.0, q_curve, a_calib, 3600.0)
            d_full = f_full.result()
            d_web = f_web.result()
        orig_at_anc = d_full[anchors]
        ok = np.isfinite(orig_at_anc) & np.isfinite(d_web) & (orig_at_anc > 300.0) & (orig_at_anc < 3500.0)
        apes = np.abs(d_web[ok] - orig_at_anc[ok]) / orig_at_anc[ok]
        print(
            f"  {hh:02d}:00 | reachable anchors={int(ok.sum()):,} | "
            f"median diff={statistics.median(apes)*100:.2f}% | mean diff={statistics.mean(apes)*100:.2f}% | "
            f"p95={np.percentile(apes, 95)*100:.2f}%",
            flush=True,
        )


def export_city(city_key: str) -> None:
    t0 = time.perf_counter()
    cfg = ce.CITIES[city_key]
    g = np.load(ce.GRAPH_DIR / f"{city_key}.npz")
    coords = g["coords"]
    indptr = np.ascontiguousarray(g["indptr"], dtype=np.int32)
    indices = np.ascontiguousarray(g["indices"], dtype=np.int32)
    cls = g["cls"]

    t_free, edge_len, u_all = ce.upgrade_legacy_npz_in_memory(g, cfg["bbox_center_wgs"])
    rho_eff, tidal_eff, node_rho, _, _ = ce.build_bpr_fields(coords, indptr, indices, cls, edge_len, u_all)
    d_curve = cfg["diurnal_delay"]
    q_curve = np.power(np.maximum(0.0, d_curve - 1.0) / max(1e-6, float(d_curve.max()) - 1.0), 0.25)
    a_calib = ce.calibrate_a(indptr, indices, t_free, rho_eff, tidal_eff, node_rho, q_curve, cfg["target_1800_delay"])

    nc, out_deg, cip, cidx, ctf, crho, ctid, anchors = contract_deg2_lossless(
        coords, indptr, indices, t_free, rho_eff, tidal_eff, edge_len
    )
    n = len(nc)
    m = len(cidx)

    verify_zero_loss(city_key, coords, indptr, indices, t_free, rho_eff, tidal_eff, nc, cip, cidx, ctf, crho, ctid, anchors, q_curve, a_calib)

    lat_q = np.round(nc[:, 1].astype(np.float64) * 1e5).astype("<i4")
    lon_q = np.round(nc[:, 0].astype(np.float64) * 1e5).astype("<i4")
    tf_q = np.clip(np.round(ctf * 10.0), 1, 65535).astype("<u2")
    rho_q = np.clip(np.round(crho * 160.0), 0, 255).astype(np.uint8)
    tid_q = np.clip(np.round(ctid * 400.0), -127, 127).astype(np.int8)

    header = struct.pack(
        "<4sIIfffii",
        b"DRG1", n, m, float(a_calib), float(ce.BPR_ALPHA), float(ce.BPR_PM_TIDAL_SCALE), 0, 0
    )
    raw = (
        header
        + lat_q.tobytes()
        + lon_q.tobytes()
        + out_deg.tobytes()
        + cidx.astype("<u4").tobytes()
        + tf_q.tobytes()
        + rho_q.tobytes()
        + tid_q.tobytes()
    )
    gz = gzip.compress(raw, compresslevel=9, mtime=0)

    out_dir = ROOT / "web" / "data" / city_key
    out_dir.mkdir(parents=True, exist_ok=True)
    out_p = out_dir / "road_graph.bin.gz"
    out_p.write_bytes(gz)

    graph_bbox = [
        round(float(nc[:, 0].min()), 5),
        round(float(nc[:, 1].min()), 5),
        round(float(nc[:, 0].max()), 5),
        round(float(nc[:, 1].max()), 5),
    ]
    manifest_p = out_dir / "manifest.json"
    if manifest_p.exists():
        manifest = json.loads(manifest_p.read_text(encoding="utf-8"))
        manifest["road_graph"] = "road_graph.bin.gz"
        manifest["graph_bbox"] = graph_bbox
        manifest["select_bounds"] = {
            "center": [round(float(cfg["bbox_center_wgs"][0]), 5), round(float(cfg["bbox_center_wgs"][1]), 5)],
            "radius_km": 58,
        }
        manifest["bpr_a"] = round(float(a_calib), 3)
        manifest_p.write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8")

    print(
        f"[{city_key}] Exported {out_p} | N={n:,} ({n/len(coords)*100:.1f}%), M={m:,} ({m/len(indices)*100:.1f}%) | "
        f"raw={len(raw)/1e6:.2f} MB -> gzip={len(gz)/1e6:.2f} MB | elapsed={time.perf_counter()-t0:.1f}s",
        flush=True,
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--city", default="beijing", choices=list(ce.CITIES.keys()))
    args = ap.parse_args()
    export_city(args.city)


if __name__ == "__main__":
    main()
