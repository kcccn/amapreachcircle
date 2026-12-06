"""随机抽查 10 个城市，导出等时圈叠加国界轮廓的 PNG（CLAUDE.md 2.5）。

用 SVG 绘图，再调用 ffmpeg（librsvg）转 PNG，避免额外依赖。
"""
import json
import math
import random
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
RANKING = ROOT / "data" / "out" / "ranking.json"
LAND = ROOT / "data" / "raw" / "china_land.geojson"
OUT = ROOT / "data" / "checks" / "png"

W = 900


def rings(geom):
    t = geom["type"]
    c = geom["coordinates"]
    if t == "Polygon":
        return c
    out = []
    for poly in c:
        out.extend(poly)
    return out


def path_d(rings_, project):
    parts = []
    for ring in rings_:
        pts = [project(lng, lat) for lng, lat in ring]
        if not pts:
            continue
        d = "M" + " L".join(f"{x:.1f},{y:.1f}" for x, y in pts) + " Z"
        parts.append(d)
    return " ".join(parts)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    data = json.loads(RANKING.read_text(encoding="utf-8"))
    land = json.loads(LAND.read_text(encoding="utf-8"))["features"][0]["geometry"]
    land_polys = [land["geometry"] if "geometry" in land else land]
    polys = land_polys[0] if isinstance(land_polys[0], dict) else land
    all_rings = rings(polys)

    cities = [c for c in data["cities"] if c["area_km2"] > 0 and c["polygon_render"]]
    random.seed(42)
    sample = random.sample(cities, 10)

    names = []
    for c in sample:
        city_rings = rings(c["polygon_render"])
        xs = [p[0] for r in city_rings for p in r]
        ys = [p[1] for r in city_rings for p in r]
        minx, maxx = min(xs), max(xs)
        miny, maxy = min(ys), max(ys)
        padx = (maxx - minx) * 0.18 + 0.02
        pady = (maxy - miny) * 0.18 + 0.02
        minx, maxx = minx - padx, maxx + padx
        miny, maxy = miny - pady, maxy + pady
        cx, cy = (minx + maxx) / 2, (miny + maxy) / 2
        coslat = math.cos(math.radians(cy))
        w = (maxx - minx) * coslat
        h = maxy - miny
        size = max(w, h)
        half_w = size / 2 / coslat
        half_h = size / 2

        def project(lng, lat, cx=cx, cy=cy, hw=half_w, hh=half_h):
            x = (lng - cx) / hw * (W / 2) + W / 2
            y = (cy - lat) / hh * (W / 2) + W / 2
            return x, y

        step = 0.5 if size > 3 else 0.2 if size > 1.2 else 0.05
        grid = []
        gx = math.floor(minx / step) * step
        while gx <= maxx:
            x, _ = project(gx, cy)
            grid.append(f'<line x1="{x:.1f}" y1="0" x2="{x:.1f}" y2="{W}" stroke="#1E2430"/>')
            gx += step
        gy = math.floor(miny / step) * step
        while gy <= maxy:
            _, y = project(cx, gy)
            grid.append(f'<line x1="0" y1="{y:.1f}" x2="{W}" y2="{y:.1f}" stroke="#1E2430"/>')
            gy += step
        grid = "".join(grid)
        land_path = path_d(all_rings, project)
        city_path = path_d(city_rings, project)
        ox, oy = project(c["lng"], c["lat"])
        km = 20
        bar = km / (111.32 * coslat) / half_w * (W / 2)
        name = f"{c['rank']:03d}_{c['adcode']}_{c['name']}"
        svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{W}">
<rect width="{W}" height="{W}" fill="#0F1115"/>
{grid}<path d="{land_path}" fill="none" stroke="#3A4256" stroke-width="1.2"/>
<path d="{city_path}" fill="#FFB020" fill-opacity="0.45" stroke="#FFB020" stroke-width="2"/>
<circle cx="{ox:.1f}" cy="{oy:.1f}" r="6" fill="#ffffff"/>
<line x1="{W-40-bar:.1f}" y1="{W-40}" x2="{W-40}" y2="{W-40}" stroke="#ffffff" stroke-width="2"/>
<text x="{W-40-bar/2:.1f}" y="{W-52}" fill="#ffffff" font-size="18" font-family="Microsoft YaHei" text-anchor="middle">{km} km</text>
<text x="24" y="40" fill="#ffffff" font-size="24" font-family="Microsoft YaHei">{c['name']} · {c['area_km2']} km² · 第 {c['rank']} 名</text>
</svg>"""
        svg_path = OUT / f"{name}.svg"
        svg_path.write_text(svg, encoding="utf-8")
        subprocess.run(
            ["ffmpeg", "-y", "-i", str(svg_path), "-frames:v", "1", str(OUT / f"{name}.png")],
            check=True,
            capture_output=True,
        )
        names.append(f"{c['name']}（第 {c['rank']} 名，{c['area_km2']} km²）")
        print("wrote", name + ".png")

    report = ROOT / "data" / "checks" / "report.md"
    text = report.read_text(encoding="utf-8")
    listing = "\n".join(f"- {n}" for n in names)
    text = text.replace(
        "- 待接入底图后生成（当前为 dev 阶段）。",
        f"随机种子 42，10 个城市（`data/checks/png/`）：\n{listing}\n\n- 人工检查结论：待确认。",
    )
    report.write_text(text, encoding="utf-8")
    print("updated", report)


if __name__ == "__main__":
    main()
