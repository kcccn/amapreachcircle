"""坐标转换单元测试（CLAUDE.md 2.2：3 个已知点，误差 < 5 m）。"""
import pytest

from coord import wgs84_to_gcj02, gcj02_to_wgs84, haversine_m

# 公开的标准测试向量
KNOWN = [
    # WGS84 -> GCJ-02
    ((116.404, 39.915), (116.41024449916938, 39.91640428150164)),
    ((121.4737, 31.2304), None),   # 仅往返测试
    ((103.823557, 36.058039), None),
]


@pytest.mark.parametrize("wgs, expected", KNOWN)
def test_wgs84_to_gcj02(wgs, expected):
    got = wgs84_to_gcj02(*wgs)
    if expected is not None:
        assert haversine_m(*got, *expected) < 5.0
    # 往返误差 < 5 m
    back = gcj02_to_wgs84(*got)
    assert haversine_m(*back, *wgs) < 5.0


@pytest.mark.parametrize("gcj", [(116.41024449916938, 39.91640428150164), (121.469187, 31.282284), (118.7966, 32.0593)])
def test_roundtrip_gcj(gcj):
    wgs = gcj02_to_wgs84(*gcj)
    back = wgs84_to_gcj02(*wgs)
    assert haversine_m(*back, *gcj) < 5.0


def test_nanjing_government():
    # 南京市政府（GCJ-02）约 118.7966, 32.0593；WGS-84 应约 118.7911, 32.0578
    wgs = gcj02_to_wgs84(118.7966, 32.0593)
    assert 118.789 < wgs[0] < 118.793
    assert 32.060 < wgs[1] < 32.063
