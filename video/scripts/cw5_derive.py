"""CW5 派生数据：教学镜头用的等时圈边界点等。输出 src/cw5/derived5.json。"""
import json, math
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
M = json.loads((ROOT / "public/commute_wars/manifest.json").read_text(encoding="utf-8"))
O = {o["id"]: o for o in M["origins"]}
G = 384


def field(oid, h):
    a = np.asarray(Image.open(ROOT / f"public/ep01/fields/{oid}_{h:02d}.png").convert("RGB")).astype(np.int32)
    return a[..., 0] * 256 + a[..., 1]


def to_wgs(o, col, row):
    w, s, e, n = o["bbox_wgs"]
    return [w + (col + 0.5) / G * (e - w), n - (row + 0.5) / G * (n - s)]


def edge_point(oid, h, minutes, bearing_deg):
    """沿方位角从起点往外走，返回最后一个 <= minutes 的格点（等时圈边界）"""
    o = O[oid]
    f = field(oid, h)
    w, s, e, n = o["bbox_wgs"]
    c0 = (o["wgs"][0] - w) / (e - w) * G
    r0 = (n - o["wgs"][1]) / (n - s) * G
    b = math.radians(bearing_deg)
    last = None
    for k in range(1, G):
        c, r = c0 + math.sin(b) * k, r0 - math.cos(b) * k
        ci, ri = int(c), int(r)
        if not (0 <= ci < G and 0 <= ri < G):
            break
        if f[ri, ci] <= minutes * 60:
            last = (ci, ri)
    return to_wgs(o, *last)


out = {
    "zgc_edge15": edge_point("zgc", 18, 15, 120),
    "zgc_inside15": edge_point("zgc", 18, 7, 120),
    "zgc_edge60": edge_point("zgc", 18, 60, 150),
    "zgc03_edge60": edge_point("zgc", 3, 60, 235),
    "zgc18_edge60": edge_point("zgc", 18, 60, 235),
    "wuhuan_km2": 667,
}
for k in ("pkx", "wfj"):
    print(k, O[k]["wgs"])
for k in ("daxing", "xidan", "zgc"):
    print(k, "bbox", O[k]["bbox_wgs"])
print(out)
(ROOT / "src/cw5/derived5.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
