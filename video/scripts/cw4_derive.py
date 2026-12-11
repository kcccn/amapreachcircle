"""从等时场 PNG 推导 v4 视频需要、但 manifest 里没有的数字 -> src/cw4/derived.json

用法: python scripts/cw4_derive.py
- 南北不对称：起点纬线以北 / 以南的 1 小时可达面积，08:00 相对 03:00 的保留率
面积按格网经纬度近似（与 manifest 总面积误差 < 0.3%）。
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
M = json.loads((ROOT / "src/data/beijing_manifest.json").read_text(encoding="utf-8"))
O = {o["id"]: o for o in M["origins"]}


def field(oid, h):
    a = np.array(Image.open(ROOT / f"public/ep01/fields/{oid}_{h:02d}.png").convert("RGB")).astype(int)
    return a[..., 0] * 256 + a[..., 1]


def ns(oid, h, sec=3600):
    o = O[oid]
    x0, y0, x1, y1 = o["bbox_wgs"]
    v = field(oid, h)
    n = v.shape[0]
    lats = y1 - (np.arange(n) + 0.5) / n * (y1 - y0)
    cell = ((x1 - x0) / n * 111.32 * np.cos(np.radians(lats))) * ((y1 - y0) / n * 111.32)
    a = (v < sec) * cell[:, None]
    north = float(a[lats > o["wgs"][1]].sum())
    return north, float(a.sum()) - north


out = {}
for oid in ("tty", "hlg"):
    n3, s3 = ns(oid, 3)
    n8, s8 = ns(oid, 8)
    out[oid] = {"north_ret_08": round(n8 / n3, 4), "south_ret_08": round(s8 / s3, 4), "total_03": round(n3 + s3), "total_08": round(n8 + s8)}


def meet(a, b, h):
    """a、b 两起点同时出发：共同 1 小时可达面积 + 最早相遇时间/地点（在 a 的格网上采样 b）。"""
    oa, ob = O[a], O[b]
    ax0, ay0, ax1, ay1 = oa["bbox_wgs"]
    bx0, by0, bx1, by1 = ob["bbox_wgs"]
    va, vb = field(a, h), field(b, h)
    n = va.shape[0]
    lats = ay1 - (np.arange(n) + 0.5) / n * (ay1 - ay0)
    lons = ax0 + (np.arange(n) + 0.5) / n * (ax1 - ax0)
    LON, LAT = np.meshgrid(lons, lats)
    bi = np.clip(((by1 - LAT) / (by1 - by0) * n).astype(int), 0, n - 1)
    bj = np.clip(((LON - bx0) / (bx1 - bx0) * n).astype(int), 0, n - 1)
    inside = (LAT > by0) & (LAT < by1) & (LON > bx0) & (LON < bx1)
    tb = np.where(inside, vb[bi, bj], 65535)
    cell = ((ax1 - ax0) / n * 111.32 * np.cos(np.radians(lats))) * ((ay1 - ay0) / n * 111.32)
    both = (va < 3600) & (tb < 3600)
    area = float((both * cell[:, None]).sum())
    t = np.maximum(va, tb).astype(float)
    t[(va >= 40000) | (tb >= 40000)] = np.inf
    k = np.unravel_index(np.argmin(t), t.shape)
    return {"overlap_km2": round(area), "first_meet_min": round(float(t[k]) / 60, 1), "first_meet_wgs": [round(float(LON[k]), 4), round(float(LAT[k]), 4)]}


def t_at(oid, h, lon, lat):
    o = O[oid]
    x0, y0, x1, y1 = o["bbox_wgs"]
    v = field(oid, h)
    n = v.shape[0]
    return round(float(v[int((y1 - lat) / (y1 - y0) * n), int((lon - x0) / (x1 - x0) * n)]) / 60, 1)


def km(a, b):
    return ((a[0] - b[0]) * 85.4) ** 2 + ((a[1] - b[1]) * 111.2) ** 2


NODES = [("wks", "五棵松", (116.274, 39.907)), ("ftkjy", "丰台科技园", (116.2975, 39.8256)), ("langfa", "南五环 · 狼垡", (116.328, 39.786))]
pkx = O["pkx"]["wgs"]
out["airport"] = {
    "hour": 18,
    "nodes": [{"id": i, "name": nm, "wgs": list(p), "min": t_at("zgc", 18, *p)} for i, nm, p in NODES],
    "langfa_to_pkx_km": round(km(NODES[2][2], pkx) ** 0.5, 1),
    "zgc_to_pkx_km": round(km(O["zgc"]["wgs"], pkx) ** 0.5, 1),
}
out["dinner"] = {"h03": meet("zgc", "tongzhou", 3), "h18": meet("zgc", "tongzhou", 18)}
(ROOT / "src/cw4/derived.json").write_text(json.dumps(out, indent=2, ensure_ascii=False), encoding="utf-8")
print(json.dumps(out, indent=2))
