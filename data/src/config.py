"""全局参数：只在这里定义一次。与 CLAUDE.md 第 1 节口径保持一致。"""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _load_dotenv():
    """把仓库根目录 .env 读入环境变量；不打印、不写回。"""
    p = ROOT / ".env"
    if not p.exists():
        return
    for line in p.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_load_dotenv()

DATA = ROOT / "data"
RAW = DATA / "raw"
CACHE = DATA / "cache"
OUT = DATA / "out"
CHECKS = DATA / "checks"

CITY_CSV = RAW / "cities.csv"
RANKING_JSON = OUT / "ranking.json"

# ---- 等时圈接口（CLAUDE.md 2.3）----
MAPBOX_ISOCHRONE = "https://api.mapbox.com/isochrone/v1/mapbox/driving/{lng},{lat}"
ISOCHRONE_PARAMS = {
    "contours_minutes": 60,
    "polygons": "true",
    "denoise": 1,
    "generalize": 0,
}
PROFILE = "driving"
MINUTES = 60
REQUEST_INTERVAL_SEC = 1.2   # 限速
MAX_RETRIES = 3              # 失败重试 3 次（指数退避）

# ---- 面积口径（CLAUDE.md 1）----
EQUAL_AREA_PROJ = (
    "+proj=aea +lat_1=25 +lat_2=47 +lat_0=0 +lon_0=105 "
    "+datum=WGS84 +units=m +no_defs"
)
SIMPLIFY_TOLERANCE_M = 200.0  # 仅用于渲染多边形，面积用未简化版本

# ---- 城市表来源（写入 meta）----
CITY_TABLE_SOURCE = "阿里云 DataV 行政区划（高德口径行政区中心点）"
CITY_TABLE_URL = "https://geo.datav.aliyun.com/areas_v3/bound/{adcode}_full.json"
CITY_TABLE_FETCH_DATE = "2026-12-02"

# ---- 校验阈值（CLAUDE.md 2.5）----
SNAP_WARN_M = 500.0
AREA_MIN_WARN_KM2 = 500.0
CLIPPED_WARN_RATIO = 0.20

REGION_BY_PROVINCE = {
    # 东部
    "北京市": "东部", "天津市": "东部", "河北省": "东部", "上海市": "东部",
    "江苏省": "东部", "浙江省": "东部", "福建省": "东部", "山东省": "东部",
    "广东省": "东部", "海南省": "东部",
    # 中部
    "山西省": "中部", "安徽省": "中部", "江西省": "中部", "河南省": "中部",
    "湖北省": "中部", "湖南省": "中部",
    # 西部
    "内蒙古自治区": "西部", "广西壮族自治区": "西部", "重庆市": "西部",
    "四川省": "西部", "贵州省": "西部", "云南省": "西部", "西藏自治区": "西部",
    "陕西省": "西部", "甘肃省": "西部", "青海省": "西部", "宁夏回族自治区": "西部",
    "新疆维吾尔自治区": "西部",
    # 东北
    "辽宁省": "东北", "吉林省": "东北", "黑龙江省": "东北",
}
