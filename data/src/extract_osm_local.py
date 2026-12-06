"""从本地 OSM 数据（Geofabrik 中国 pbf）中抽取出镜城市视野内的路网和河流，不再依赖 Overpass 公共服务器。

输入：data/raw/osm/china-latest.osm.pbf、video/public/fields/*.json（取各城市视野范围）
输出：data/cache/osm/{adcode}.json，格式与 Overpass 响应兼容（elements: id / tags / geometry[{lat,lon}]），
      build_basemap.py 会直接读取这个缓存。
保留：highway = motorway | trunk | primary | secondary，waterway = river。

实现说明（2026-12 重写）：
- 进程内关闭 GC：几百万个小对象会让分代回收把 CPU 全吃掉（上一版在 200 万 way 处接近卡死）。
- way 边扫描边写入 data/cache/osm_parts/{adcode}.jsonl，不再把所有 way 攒在 Python 字典里，
  避免内存被撑到 5 GB 后系统换页。
- 扫描结束后再把每个城市的 jsonl 拼成最终 JSON。

用法：python -X utf8 extract_osm_local.py
"""
import gc
import glob
import json
import sys
import time

import osmium

from build_basemap import FIELDS, OSM_CACHE, view_bbox_wgs
from config import RAW

PBF = RAW / "osm" / "china-latest.osm.pbf"
PARTS = OSM_CACHE.parent / "osm_parts"
ROAD = {"motorway", "trunk", "primary", "secondary"}


def main():
    only = set(sys.argv[1:])
    boxes = {}
    for p in sorted(glob.glob(str(FIELDS / "*.json"))):
        meta = json.loads(open(p, encoding="utf-8").read())
        if only and meta["adcode"] not in only:
            continue
        boxes[meta["adcode"]] = view_bbox_wgs(meta)  # (s, w, n, e)
    print(f"城市视野 {len(boxes)} 个；读取 {PBF.name}（{PBF.stat().st_size / 1e9:.2f} GB）", flush=True)

    PARTS.mkdir(parents=True, exist_ok=True)
    files = {code: open(PARTS / f"{code}.jsonl", "w", encoding="utf-8") for code in boxes}
    counts = {code: 0 for code in boxes}

    gc.disable()
    t0 = time.time()
    n_way = n_keep = 0
    fp = (
        osmium.FileProcessor(str(PBF))
        .with_locations("flex_mem")
        .with_filter(osmium.filter.KeyFilter("highway", "waterway"))
    )
    box_items = list(boxes.items())
    for o in fp:
        if not o.is_way():
            continue
        n_way += 1
        tags = o.tags
        hw = tags.get("highway")
        ww = tags.get("waterway")
        if not ((hw in ROAD) or ww == "river"):
            continue
        lats = []
        lons = []
        for nd in o.nodes:
            loc = nd.location
            if loc.valid():
                lats.append(loc.lat)
                lons.append(loc.lon)
        n_pts = len(lats)
        if n_pts < 2:
            continue
        wmin, wmax, smin, smax = min(lons), max(lons), min(lats), max(lats)

        keep = {}
        for code, (s, w, n, e) in box_items:
            if wmax < w or wmin > e or smax < s or smin > n:
                continue
            keep[code] = True

        if not keep:
            continue
        n_keep += 1

        name = tags.get("name")
        ref = tags.get("ref")
        t = []
        if hw:
            t.append('"highway":' + json.dumps(hw))
        if ww:
            t.append('"waterway":' + json.dumps(ww))
        if name:
            t.append('"name":' + json.dumps(name, ensure_ascii=False))
        if ref:
            t.append('"ref":' + json.dumps(ref))
        geom = ",".join('{"lat":%.7f,"lon":%.7f}' % (la, lo) for la, lo in zip(lats, lons))
        line = '{"type":"way","id":%d,"tags":{%s},"geometry":[%s]}\n' % (o.id, ",".join(t), geom)
        for code in keep:
            files[code].write(line)
            counts[code] += 1

        if n_way % 500000 == 0:
            el = time.time() - t0
            print(
                f"  已处理带 highway/waterway 的 way {n_way:,}，命中 {n_keep:,}，用时 {el:.0f}s",
                flush=True,
            )

    for f in files.values():
        f.close()

    print(f"扫描完成：{n_way:,} way，命中 {n_keep:,}，用时 {time.time() - t0:.0f}s", flush=True)

    OSM_CACHE.mkdir(parents=True, exist_ok=True)
    for code, b in boxes.items():
        part = PARTS / f"{code}.jsonl"
        body = []
        with open(part, encoding="utf-8") as f:
            for ln in f:
                body.append(ln.strip())
        (OSM_CACHE / f"{code}.json").write_text(
            '{"source":"Geofabrik china-latest.osm.pbf","bbox":%s,"elements":[%s]}'
            % (json.dumps(list(b)), ",".join(body)),
            encoding="utf-8",
        )
        print(f"{code}: {counts[code]:,} 条", flush=True)
    print(f"完成，用时 {time.time() - t0:.0f}s")


if __name__ == "__main__":
    sys.exit(main())
