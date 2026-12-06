"""把 EP01 底图 JSON 光栅化为每个镜头 16:9 视野的 3× 超采样 PNG。

输入：video/public/ep01/beijing_basemap.json（extract_ep01_beijing.py 产物）
输出：video/public/ep01/basemap/{id}_base.png / {id}_lit.png

每个镜头的视野：场 bbox 高度铺满屏幕高度，左右各露出约 420 px（与
video/src/ep01/geo.ts 的 viewForOrigin 完全一致）。
"""
import json
import math
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
BM_PATH = ROOT / "video" / "public" / "ep01" / "beijing_basemap.json"
MANIFEST = ROOT / "web" / "data" / "beijing" / "manifest.json"
OUT = ROOT / "video" / "public" / "ep01" / "basemap"

W, H = 1920, 1080
SS = 3
ONLY = ["xidan", "xeqi", "zgc", "guomao", "yizhuang", "wangjing", "tty", "jrj", "daxing", "tongzhou", "hlg"]


def merc_y(lat):
    return math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))


def view_for(bbox):
    min_lon, min_lat, max_lon, max_lat = bbox
    y0, y1 = merc_y(min_lat), merc_y(max_lat)
    cx = (math.radians(min_lon) + math.radians(max_lon)) / 2
    cy = (y0 + y1) / 2
    hm = y1 - y0
    wm = hm * 16 / 9
    return cx - wm / 2, cx + wm / 2, cy - hm / 2, cy + hm / 2


def blend(fg, a, bg=(15, 22, 36)):
    return tuple(round(f * a + b * (1 - a)) for f, b in zip(fg, bg))


def main():
    bm = json.loads(BM_PATH.read_text(encoding="utf-8"))
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    origins = {o["id"]: o for o in manifest["origins"]}
    OUT.mkdir(parents=True, exist_ok=True)

    for oid in ONLY:
        if oid not in origins:
            print("skip", oid)
            continue
        if (OUT / f"{oid}_base.png").exists() and (OUT / f"{oid}_lit.png").exists():
            print(f"{oid}: cached")
            continue
        vx0, vx1, vy0, vy1 = view_for(origins[oid]["bbox_wgs"])
        wm = vx1 - vx0
        hm = vy1 - vy0

        def px(lon):
            return (math.radians(lon) - vx0) / wm * W * SS

        def py(lat):
            return (vy1 - merc_y(lat)) / hm * H * SS

        base = Image.new("RGB", (W * SS, H * SS), (15, 22, 36))
        d = ImageDraw.Draw(base)

        # 2D 水体：外环镂空为海面深蓝，内环恢复陆地（无描边）
        for poly in bm.get("water", []):
            outer = [(px(x), py(y)) for x, y in poly["outer"]]
            if len(outer) >= 3:
                d.polygon(outer, fill=(6, 11, 22))
            for hole in poly.get("holes", []):
                pts = [(px(x), py(y)) for x, y in hole]
                if len(pts) >= 3:
                    d.polygon(pts, fill=(15, 22, 36))

        river_col = blend((48, 152, 218), 0.40)
        for ls in bm.get("rivers", []):
            if len(ls) < 2:
                continue
            d.line([(px(x), py(y)) for x, y in ls], fill=river_col, width=max(1, round(1.2 * SS)), joint="curve")

        style = [
            ("secondary", blend((148, 168, 196), 0.07), 0.65),
            ("primary", blend((168, 188, 214), 0.11), 0.9),
            ("trunk", blend((188, 206, 228), 0.15), 1.1),
            ("motorway", blend((210, 224, 242), 0.22), 1.45),
        ]
        for key, col, lw in style:
            for ls in bm["roads"].get(key, []):
                if len(ls) < 2:
                    continue
                d.line([(px(x), py(y)) for x, y in ls], fill=col, width=max(1, round(lw * SS)), joint="curve")

        base.save(OUT / f"{oid}_base.png", optimize=True)

        lit = Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))
        ld = ImageDraw.Draw(lit)
        for ls in bm.get("rivers", []):
            if len(ls) < 2:
                continue
            ld.line([(px(x), py(y)) for x, y in ls], fill=(96, 216, 255, 148), width=max(1, round(1.35 * SS)), joint="curve")
        lit_style = [
            ("secondary", (255, 255, 255, 107), 0.9),
            ("primary", (255, 255, 255, 148), 1.15),
            ("trunk", (255, 255, 255, 189), 1.4),
            ("motorway", (255, 255, 255, 242), 1.85),
        ]
        for key, col, lw in lit_style:
            for ls in bm["roads"].get(key, []):
                if len(ls) < 2:
                    continue
                ld.line([(px(x), py(y)) for x, y in ls], fill=col, width=max(1, round(lw * SS)), joint="curve")
        lit.save(OUT / f"{oid}_lit.png", optimize=True)
        print(f"{oid}: base { (OUT / f'{oid}_base.png').stat().st_size/1e6:.1f}MB lit { (OUT / f'{oid}_lit.png').stat().st_size/1e6:.1f}MB")


if __name__ == "__main__":
    main()
