"""由缓存生成 ranking.json 与 checks/report.md。

用法：
  python build_ranking.py --dev   # 5 城
  python build_ranking.py         # 全量
"""
import argparse
import csv
import json
from datetime import datetime, timezone

from config import (CACHE, CHECKS, OUT, RAW, RANKING_JSON, PROFILE, MINUTES,
                    EQUAL_AREA_PROJ, CITY_TABLE_SOURCE, CITY_TABLE_FETCH_DATE,
                    SNAP_WARN_M, AREA_MIN_WARN_KM2, CLIPPED_WARN_RATIO, REGION_BY_PROVINCE)
from postprocess import load_land, process_city, to_equal_area

DEV_ADCODES = ["310100", "510100", "620100", "540100", "460100"]
DEV_OVERRIDES = {"310100": {"adcode": "310100", "name": "上海市", "province": "上海市", "level": "city"}}


def load_cities(dev):
    rows = list(csv.DictReader((RAW / "cities.csv").open(encoding="utf-8")))
    if not dev:
        return rows
    by = {r["adcode"]: r for r in rows}
    return [by.get(a) or DEV_OVERRIDES[a] for a in DEV_ADCODES]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dev", action="store_true")
    args = ap.parse_args()

    land = load_land(RAW / "china_land.geojson")
    land_ea = to_equal_area(land)
    cities = load_cities(args.dev)
    results, diags, skipped = [], [], []
    for c in cities:
        ad = c["adcode"]
        cp = CACHE / f"{ad}.json"
        if not cp.exists():
            skipped.append({"adcode": ad, "name": c["name"], "reason": "cache missing"})
            continue
        rec = json.loads(cp.read_text(encoding="utf-8"))
        try:
            res, diag = process_city(rec, land_ea)
        except Exception as e:  # noqa: BLE001
            skipped.append({"adcode": ad, "name": c["name"], "reason": str(e)})
            continue
        origin_wgs = rec["center_wgs"]
        row = {
            "adcode": ad,
            "name": c["name"],
            "province": c["province"],
            "region": REGION_BY_PROVINCE.get(c["province"], "西部"),
            "lng": round(origin_wgs[0], 6),
            "lat": round(origin_wgs[1], 6),
            **res,
        }
        results.append(row)
        diags.append({**row, **diag})

    caps = {}
    cap_rows = list(csv.DictReader((RAW / "provincial_capitals.csv").open(encoding="utf-8")))
    for r in cap_rows:
        caps[r["province"]] = r["adcode"]
    for r in results:
        r["is_capital"] = caps.get(r["province"]) == r["adcode"]
        r["is_municipality"] = r["province"] in ("北京市", "天津市", "上海市", "重庆市")

    results.sort(key=lambda r: (-r["area_km2"], r["adcode"]))
    for i, r in enumerate(results, 1):
        r["rank"] = i
    # 省内排名
    by_prov = {}
    for r in results:
        by_prov.setdefault(r["province"], []).append(r)
    for prov, lst in by_prov.items():
        lst.sort(key=lambda r: (-r["area_km2"], r["adcode"]))
        for i, r in enumerate(lst, 1):
            r["rank_in_province"] = i

    meta = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "scope": "dev-5" if args.dev else "full",
        "source": "Mapbox Isochrone API (OSM-based)",
        "profile": PROFILE,
        "minutes": MINUTES,
        "projection": EQUAL_AREA_PROJ,
        "city_table_source": CITY_TABLE_SOURCE,
        "city_table_date": CITY_TABLE_FETCH_DATE,
        "origin": "各市人民政府驻地（GaoHR 2020, WGS-84）",
        "coordinate_note": "cities.lng/lat 与 polygon_render 均为 WGS-84",
        "boundary_source": json.loads((RAW / "boundary_meta.json").read_text(encoding="utf-8"))["source"],
        "validation": None,
        "reference": {
            "shanghai_area_km2": 6340.5,
            "source": "上海市人民政府公布的市域总面积（约 6340 km²），仅用于画面参照，不参与排名",
        },
        "limitations": [
            "不含实时路况",
            "OSM 路网在部分地区不完整",
            "政府驻地为 2020 年数据，个别城市可能已搬迁",
        ],
    }
    payload = {"meta": meta, "cities": results}
    OUT.mkdir(parents=True, exist_ok=True)
    RANKING_JSON.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")

    write_report(results, diags, skipped, meta, args.dev)
    print(f"wrote {RANKING_JSON} cities={len(results)} skipped={len(skipped)}")
    for r in results[:10]:
        print(f"  #{r['rank']:>3} {r['name']:<8} {r['area_km2']:>8} km²  clipped={r['clipped_ratio']:.2f}")


def write_report(results, diags, skipped, meta, dev):
    CHECKS.mkdir(parents=True, exist_ok=True)

    def low_area(r):
        return r["area_km2"] < AREA_MIN_WARN_KM2

    def heavy_clip(r):
        return r["clipped_ratio"] > CLIPPED_WARN_RATIO

    def weak_snap(d):
        return d["snap_dist_m"] > SNAP_WARN_M

    lines = ["# 校验报告", "", f"- 生成时间：{meta['generated_at']}",
             f"- 范围：{meta['scope']}", f"- 城市数：{len(results)}", ""]
    lines += ["## 1. 城市数量 / 缺失 / 重复", "",
              f"- 输出城市数：{len(results)}",
              f"- 跳过：{len(skipped)}"]
    if skipped:
        lines += ["", "| adcode | 城市 | 原因 |", "|---|---|---|"]
        lines += [f"| {s['adcode']} | {s['name']} | {s['reason']} |" for s in skipped]
    lines += ["", "## 2. 起点吸附 / 原点在多边形内", ""]
    bad_snap = [d for d in diags if weak_snap(d)]
    if bad_snap:
        lines += ["| 城市 | 距最近连通块 |", "|---|---|"]
        lines += [f"| {d['name']} | {d['snap_dist_m']} m |" for d in bad_snap]
    else:
        lines.append("- 全部起点落在等时圈内（无 > 500 m 偏移）。")
    lines += ["", "## 3. 面积极端值（< 500 km² 或前 1%）", ""]
    small = [r for r in results if low_area(r)]
    if small:
        lines += [f"- {r['name']}：{r['area_km2']} km²" for r in small]
    else:
        lines.append("- 无 < 500 km² 的城市。")
    n_top = max(1, int(len(results) * 0.01))
    lines.append(f"- 前 1%（{n_top} 个）：" + "、".join(f"{r['name']} {r['area_km2']}" for r in results[:n_top]))
    lines += ["", "## 4. 裁剪占比 > 20%", ""]
    clipped = [r for r in results if heavy_clip(r)]
    if clipped:
        lines += [f"- {r['name']}：{r['clipped_ratio']*100:.1f}%" for r in clipped]
    else:
        lines.append("- 无。")
    lines += ["", "## 5. 随机抽查 PNG", "",
              "- 待接入底图后生成（当前为 dev 阶段）。",
              "", "## 6. 外部验证", "", "- 未执行（可选）。", ""]
    (CHECKS / "report.md").write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    main()
