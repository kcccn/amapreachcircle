"""多城真实通勤走廊定时采样器（15 市 · 93 对 OD · 186 条双向路线）。

特性：
1. 默认调用高德 Web 服务驾车路径规划（extensions=all），零额外配额提取：
   - 总耗时/总里程/平均车速、红绿灯总数、收费/限行标志；
   - TMC 分级路况里程（畅通/缓行/拥堵/严重拥堵）与拥堵占比；
   - 按道路名自动拆解「桥隧瓶颈 / 高架高速 / 地面干道」三类物理车速与 Top 3 耗时道路。
2. 每轮同步采集 15 座城市实时天气（weatherInfo），自动标记雨雪雾等异常天气。
3. 默认开启公交/地铁对比（with_transit=True），在 08:00 与 18:00 两轮自动附带采集。
4. JSONL 按日落盘至 data/cache/corridor_obs/YYYY-MM-DD.jsonl，每条实时 flush，
   天然支持中断后自动断点续跑（跳过已采集的 (run_date, slot, corridor_id, direction)）。

用法（reach_engine 环境）：
  # 立即跑 1 轮试采（例如采集当前自由流基准）
  python -X utf8 data/src/collect_corridors.py --once --slot 02:00_init

  # 连续运行 48 小时（默认开启 08:00/18:00 公交对比，支持中途重启自动续跑）
  python -X utf8 data/src/collect_corridors.py --daemon --hours 48
"""
import argparse
import datetime as dt
import gzip
import hashlib
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

from corridor_config import CITIES, CORRIDORS, LANDMARKS, SLOTS, TRANSIT_SLOTS

ROOT = Path(__file__).resolve().parent.parent.parent
OBS_DIR = ROOT / "data" / "cache" / "corridor_obs"
STATE_PATH = OBS_DIR / "state.json"
LOG_PATH = OBS_DIR / "collector.log"

TZ_CN = dt.timezone(dt.timedelta(hours=8))

RE_BRIDGE_TUNNEL = re.compile(r"(大桥|隧道|通道|跨海|跨江|过江|海底)")
RE_EXPRESS = re.compile(
    r"(高速|快速|高架|环线|内环|中环|外环|绕城|绕越|立交|沿江|广深|京港澳|沈海|沪渝|沪昆|成渝|津滨|胶州湾|机场)"
)
RE_ADVERSE_WEATHER = re.compile(r"(雨|雪|雾|霾|沙|尘|冰|雹|台风|风暴|暴)")


def now_cn() -> dt.datetime:
    return dt.datetime.now(TZ_CN)


def log(msg: str) -> None:
    line = f"[{now_cn().strftime('%Y-%m-%d %H:%M:%S')}] {msg}"
    print(line, flush=True)
    OBS_DIR.mkdir(parents=True, exist_ok=True)
    with LOG_PATH.open("a", encoding="utf-8") as f:
        f.write(line + "\n")


def load_amap_key() -> str:
    env_path = ROOT / ".env"
    if not env_path.exists():
        raise RuntimeError(f"Missing .env at {env_path}")
    for line in env_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        if k.strip() == "AMAP_WEB_KEY":
            key = v.strip().strip('"').strip("'")
            if key:
                return key
    raise RuntimeError("AMAP_WEB_KEY not found in .env")


def http_get_json(url: str, retries: int = 3, timeout: int = 12) -> dict:
    last_err = None
    for attempt in range(1, retries + 1):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "ReachCircleValidator/1.0"})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception as e:
            last_err = e
            if attempt < retries:
                time.sleep(1.5 * attempt)
    raise RuntimeError(f"HTTP failed after {retries} tries: {last_err}")


def fetch_weather_all(key: str, qps_sleep: float) -> tuple[dict, int]:
    """Fetch live weather for all 15 cities once per slot."""
    weather_map = {}
    calls = 0
    for city_key, cfg in CITIES.items():
        qs = urllib.parse.urlencode({"city": cfg["adcode"], "extensions": "base", "key": key})
        url = f"https://restapi.amap.com/v3/weather/weatherInfo?{qs}"
        try:
            d = http_get_json(url)
            calls += 1
            lives = d.get("lives") or []
            if d.get("status") == "1" and lives:
                lv = lives[0]
                w_str = str(lv.get("weather", ""))
                weather_map[city_key] = {
                    "weather": w_str,
                    "temperature_c": _to_float(lv.get("temperature_float") or lv.get("temperature")),
                    "humidity_pct": _to_float(lv.get("humidity_float") or lv.get("humidity")),
                    "wind_power": str(lv.get("windpower", "")),
                    "report_time": str(lv.get("reporttime", "")),
                    "is_adverse": bool(RE_ADVERSE_WEATHER.search(w_str)),
                }
            else:
                weather_map[city_key] = {"error": d.get("info", "unknown")}
        except Exception as e:
            weather_map[city_key] = {"error": str(e)}
        time.sleep(qps_sleep)
    return weather_map, calls


def _to_float(v, default=None):
    try:
        return float(v)
    except Exception:
        return default


def _to_int(v, default=0) -> int:
    try:
        return int(float(v))
    except Exception:
        return default


def parse_driving(d: dict) -> dict:
    if d.get("status") != "1":
        return {"error": f"{d.get('info')} ({d.get('infocode')})"}
    paths = (d.get("route") or {}).get("paths") or []
    if not paths:
        return {"error": "empty_paths"}

    p = paths[0]
    dist_m = _to_int(p.get("distance"))
    dur_s = _to_int(p.get("duration"))
    avg_speed = round((dist_m / 1000.0) / (dur_s / 3600.0), 2) if dur_s > 0 else 0.0

    tmc_smooth = tmc_slow = tmc_jam = tmc_severe = tmc_unknown = 0
    bt_dist = bt_dur = bt_jam = 0
    ex_dist = ex_dur = 0
    sf_dist = sf_dur = 0
    road_agg: dict[str, dict] = {}
    route_roads: list[str] = []
    poly_pts: list[str] = []

    for step in p.get("steps") or []:
        s_dist = _to_int(step.get("distance"))
        s_dur = _to_int(step.get("duration"))
        road = step.get("road")
        road_name = road if isinstance(road, str) and road else "无名道路"
        if road_name != "无名道路" and (not route_roads or route_roads[-1] != road_name):
            route_roads.append(road_name)
        pl = step.get("polyline")
        if isinstance(pl, str) and pl:
            poly_pts.extend(pl.split(";"))

        step_jam = 0
        for tmc in step.get("tmcs") or []:
            td = _to_int(tmc.get("distance"))
            st = str(tmc.get("status", ""))
            if st == "畅通":
                tmc_smooth += td
            elif st == "缓行":
                tmc_slow += td
            elif st == "拥堵":
                tmc_jam += td
                step_jam += td
            elif st == "严重拥堵":
                tmc_severe += td
                step_jam += td
            else:
                tmc_unknown += td

        if RE_BRIDGE_TUNNEL.search(road_name):
            bt_dist += s_dist
            bt_dur += s_dur
            bt_jam += step_jam
        elif RE_EXPRESS.search(road_name) or _to_int(step.get("toll_distance")) > 0:
            ex_dist += s_dist
            ex_dur += s_dur
        else:
            sf_dist += s_dist
            sf_dur += s_dur

        agg = road_agg.setdefault(road_name, {"road": road_name, "dist_m": 0, "dur_s": 0, "jam_m": 0})
        agg["dist_m"] += s_dist
        agg["dur_s"] += s_dur
        agg["jam_m"] += step_jam

    top_roads = sorted(road_agg.values(), key=lambda x: x["dur_s"], reverse=True)[:3]
    congestion_ratio = round((tmc_jam + tmc_severe) / max(1, dist_m), 4)
    if poly_pts:
        step_n = max(1, len(poly_pts) // 50)
        sampled = ";".join(poly_pts[::step_n])
        polyline_sha1 = hashlib.sha1(sampled.encode("ascii", errors="ignore")).hexdigest()[:12]
    else:
        polyline_sha1 = ""

    return {
        "duration_s": dur_s,
        "distance_m": dist_m,
        "avg_speed_kmh": avg_speed,
        "traffic_lights": _to_int(p.get("traffic_lights")),
        "tolls_rmb": _to_float(p.get("tolls"), 0.0),
        "toll_distance_m": _to_int(p.get("toll_distance")),
        "restriction": _to_int(p.get("restriction")),
        "tmc_smooth_m": tmc_smooth,
        "tmc_slow_m": tmc_slow,
        "tmc_jam_m": tmc_jam,
        "tmc_severe_m": tmc_severe,
        "tmc_unknown_m": tmc_unknown,
        "congestion_ratio": congestion_ratio,
        "express_dist_m": ex_dist,
        "express_dur_s": ex_dur,
        "bridge_tunnel_dist_m": bt_dist,
        "bridge_tunnel_dur_s": bt_dur,
        "bridge_tunnel_jam_m": bt_jam,
        "surface_dist_m": sf_dist,
        "surface_dur_s": sf_dur,
        "top_roads": top_roads,
        "route_roads": route_roads[:25],
        "polyline_sha1": polyline_sha1,
    }


def fetch_driving(key: str, o_gcj: list, d_gcj: list) -> tuple[dict, dict | None]:
    qs = urllib.parse.urlencode(
        {
            "origin": f"{o_gcj[0]},{o_gcj[1]}",
            "destination": f"{d_gcj[0]},{d_gcj[1]}",
            "strategy": "0",
            "extensions": "all",
            "key": key,
        }
    )
    url = f"https://restapi.amap.com/v3/direction/driving?{qs}"
    raw = http_get_json(url)
    parsed = parse_driving(raw)
    raw_path = ((raw.get("route") or {}).get("paths") or [None])[0] if raw.get("status") == "1" else None
    return parsed, raw_path


def fetch_transit(key: str, o_gcj: list, d_gcj: list, o_city: str, d_city: str) -> dict:
    params = {
        "origin": f"{o_gcj[0]},{o_gcj[1]}",
        "destination": f"{d_gcj[0]},{d_gcj[1]}",
        "city": CITIES[o_city]["transit_city"],
        "strategy": "0",
        "key": key,
    }
    if o_city != d_city:
        params["cityd"] = CITIES[d_city]["transit_city"]
    url = f"https://restapi.amap.com/v3/direction/transit/integrated?{urllib.parse.urlencode(params)}"
    d = http_get_json(url)
    if d.get("status") != "1":
        return {"error": f"{d.get('info')} ({d.get('infocode')})"}
    transits = (d.get("route") or {}).get("transits") or []
    if not transits:
        return {"error": "no_transit"}
    t0 = transits[0]
    segs = t0.get("segments") or []
    return {
        "duration_s": _to_int(t0.get("duration")),
        "distance_m": _to_int(t0.get("distance")),
        "walking_m": _to_int(t0.get("walking_distance")),
        "cost_rmb": _to_float(t0.get("cost"), 0.0),
        "segments": len(segs),
    }


def load_done_keys(day_file: Path) -> set[tuple[str, str, str]]:
    done = set()
    if not day_file.exists():
        return done
    with day_file.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                rec = json.loads(line)
                if "error" not in (rec.get("driving") or {}):
                    done.add((rec["slot"], rec["corridor_id"], rec["direction"]))
            except Exception:
                continue
    return done


def run_slot(
    key: str,
    slot_label: str,
    with_transit: bool,
    force_transit: bool = False,
    qps_sleep: float = 0.25,
) -> dict:
    OBS_DIR.mkdir(parents=True, exist_ok=True)
    t_start = now_cn()
    run_date = t_start.strftime("%Y-%m-%d")
    weekday = t_start.isoweekday()
    day_file = OBS_DIR / f"{run_date}.jsonl"
    done_keys = load_done_keys(day_file)

    do_transit = with_transit and (force_transit or (slot_label in TRANSIT_SLOTS))

    # Build directed tasks
    tasks = []
    for cid, cgroup, oc, dc, ctype, aid, bid, note in CORRIDORS:
        for direction, o_id, d_id, o_city, d_city in [
            ("ab", aid, bid, oc, dc),
            ("ba", bid, aid, dc, oc),
        ]:
            if (slot_label, cid, direction) in done_keys:
                continue
            tasks.append((cid, cgroup, ctype, direction, o_id, d_id, o_city, d_city, note))

    total_routes = len(CORRIDORS) * 2
    if not tasks:
        log(f"Slot {run_date} {slot_label} already complete ({total_routes}/{total_routes}), skipping.")
        return {"date": run_date, "slot": slot_label, "written": 0, "skipped": total_routes, "errors": 0, "calls": 0}

    log(f"Starting slot {run_date} {slot_label} | pending={len(tasks)}/{total_routes} | transit={do_transit}")
    weather_map, calls = fetch_weather_all(key, qps_sleep)

    raw_gz_file = OBS_DIR / f"raw_{run_date}.jsonl.gz"
    written = 0
    errors = 0
    with day_file.open("a", encoding="utf-8") as out_f, gzip.open(raw_gz_file, "at", encoding="utf-8") as raw_f:
        for cid, cgroup, ctype, direction, o_id, d_id, o_city, d_city, note in tasks:
            o_lm = LANDMARKS[o_id]
            d_lm = LANDMARKS[d_id]

            raw_path = None
            try:
                drv, raw_path = fetch_driving(key, o_lm["gcj"], d_lm["gcj"])
                calls += 1
            except Exception as e:
                drv = {"error": str(e)}
                errors += 1
            if "error" in drv:
                errors += 1
            time.sleep(qps_sleep)

            trn = None
            if do_transit:
                try:
                    trn = fetch_transit(key, o_lm["gcj"], d_lm["gcj"], o_city, d_city)
                    calls += 1
                except Exception as e:
                    trn = {"error": str(e)}
                time.sleep(qps_sleep)

            w_orig = weather_map.get(o_city, {})
            w_dest = weather_map.get(d_city, {}) if d_city != o_city else None

            rec = {
                "run_date": run_date,
                "weekday": weekday,
                "slot": slot_label,
                "queried_at": now_cn().isoformat(timespec="seconds"),
                "city_group": cgroup,
                "origin_city": o_city,
                "dest_city": d_city,
                "city_adcode": CITIES[o_city]["adcode"],
                "corridor_id": cid,
                "corridor_type": ctype,
                "direction": direction,
                "origin_name": o_lm["name"],
                "dest_name": d_lm["name"],
                "origin_gcj": o_lm["gcj"],
                "dest_gcj": d_lm["gcj"],
                "note": note,
                "weather": w_orig,
                "dest_weather": w_dest,
                "driving": drv,
                "transit": trn,
            }
            out_f.write(json.dumps(rec, ensure_ascii=False) + "\n")
            out_f.flush()
            if raw_path is not None:
                raw_rec = {
                    "run_date": run_date,
                    "slot": slot_label,
                    "queried_at": rec["queried_at"],
                    "corridor_id": cid,
                    "direction": direction,
                    "path": raw_path,
                }
                raw_f.write(json.dumps(raw_rec, ensure_ascii=False) + "\n")
            written += 1

    elapsed = (now_cn() - t_start).total_seconds()
    log(
        f"Finished slot {run_date} {slot_label} | written={written} errors={errors} "
        f"api_calls={calls} elapsed={elapsed:.1f}s"
    )
    return {
        "date": run_date,
        "slot": slot_label,
        "written": written,
        "skipped": total_routes - len(tasks),
        "errors": errors,
        "calls": calls,
        "elapsed_s": round(elapsed, 1),
    }


def load_or_init_state(hours: float, reset_window: bool) -> dict:
    OBS_DIR.mkdir(parents=True, exist_ok=True)
    now = now_cn()
    if STATE_PATH.exists() and not reset_window:
        try:
            st = json.loads(STATE_PATH.read_text(encoding="utf-8"))
            end_at = dt.datetime.fromisoformat(st["end_at"])
            if end_at > now:
                log(f"Resuming existing 48h window until {st['end_at']} (total_calls_so_far={st.get('total_calls', 0)})")
                return st
        except Exception:
            pass
    end_at = now + dt.timedelta(hours=hours)
    st = {
        "started_at": now.isoformat(timespec="seconds"),
        "end_at": end_at.isoformat(timespec="seconds"),
        "hours": hours,
        "total_calls": 0,
        "completed_slots": [],
    }
    STATE_PATH.write_text(json.dumps(st, ensure_ascii=False, indent=2), encoding="utf-8")
    return st


def save_state(st: dict) -> None:
    STATE_PATH.write_text(json.dumps(st, ensure_ascii=False, indent=2), encoding="utf-8")


def next_scheduled_slot(after: dt.datetime) -> tuple[dt.datetime, str]:
    """Return the next (target_datetime, slot_label) strictly >= after - 10s."""
    for day_offset in (0, 1, 2):
        day = (after + dt.timedelta(days=day_offset)).date()
        for slot in SLOTS:
            hh, mm = map(int, slot.split(":"))
            cand = dt.datetime(day.year, day.month, day.day, hh, mm, 0, tzinfo=TZ_CN)
            if cand >= after - dt.timedelta(seconds=30):
                return cand, slot
    raise RuntimeError("No upcoming slot found")


def run_daemon(key: str, hours: float, with_transit: bool, qps_sleep: float, reset_window: bool) -> None:
    st = load_or_init_state(hours, reset_window)
    end_at = dt.datetime.fromisoformat(st["end_at"])
    log(f"Daemon active | window: {st['started_at']} -> {st['end_at']} | with_transit={with_transit}")

    while True:
        now = now_cn()
        if now >= end_at:
            log(f"48h collection window complete! Total API calls: {st.get('total_calls', 0)}")
            break

        target_dt, slot_label = next_scheduled_slot(now)
        if target_dt > end_at:
            log(f"Next slot {target_dt.isoformat()} exceeds end_at {end_at.isoformat()}; exiting cleanly.")
            break

        wait_s = (target_dt - now).total_seconds()
        if wait_s > 0:
            log(f"Sleeping {wait_s/60:.1f} min until next slot {target_dt.strftime('%Y-%m-%d %H:%M')} ...")
            while True:
                rem = (target_dt - now_cn()).total_seconds()
                if rem <= 0:
                    break
                time.sleep(min(rem, 30.0))

        summary = run_slot(key, slot_label, with_transit=with_transit, qps_sleep=qps_sleep)
        st["total_calls"] = st.get("total_calls", 0) + summary["calls"]
        tag = f"{summary['date']} {summary['slot']}"
        if tag not in st.get("completed_slots", []):
            st.setdefault("completed_slots", []).append(tag)
        save_state(st)
        # Step past current slot window so next_scheduled_slot advances
        time.sleep(35.0)


def main():
    parser = argparse.ArgumentParser(description="15-city 93-OD corridor traffic collector")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--once", action="store_true", help="Run a single slot immediately")
    mode.add_argument("--daemon", action="store_true", help="Run scheduled slots continuously")
    parser.add_argument("--slot", default="", help="Custom slot label for --once (default: current HH:MM)")
    parser.add_argument("--hours", type=float, default=48.0, help="Total daemon duration in hours (default: 48)")
    parser.add_argument("--no-transit", action="store_true", help="Disable transit sampling on 08:00/18:00")
    parser.add_argument("--force-transit", action="store_true", help="Also run transit during --once")
    parser.add_argument("--qps-sleep", type=float, default=0.25, help="Seconds between API requests (default: 0.25)")
    parser.add_argument("--reset-window", action="store_true", help="Reset saved 48h window in state.json")
    args = parser.parse_args()

    key = load_amap_key()
    with_transit = not args.no_transit

    if args.once:
        slot_label = args.slot or now_cn().strftime("%H:%M_once")
        run_slot(
            key,
            slot_label,
            with_transit=with_transit,
            force_transit=args.force_transit,
            qps_sleep=args.qps_sleep,
        )
    else:
        run_daemon(
            key,
            hours=args.hours,
            with_transit=with_transit,
            qps_sleep=args.qps_sleep,
            reset_window=args.reset_window,
        )


if __name__ == "__main__":
    main()
