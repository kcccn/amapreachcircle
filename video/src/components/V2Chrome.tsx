import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import shanghaiGeo from "../data/shanghai_boundary.json";

/** 上海市行政区轮廓叠加层（以容器中心为原点，按真实物理比例尺绘制虚线轮廓）。 */
export const ShanghaiOutlineOverlay: React.FC<{
  width: number;
  height: number;
  displayMetersPerPixel: number;
  opacity?: number;
}> = ({ width, height, displayMetersPerPixel, opacity = 0.85 }) => {
  // 计算上海轮廓质心，再转本地米坐标
  const paths = React.useMemo(() => {
    const geom = (shanghaiGeo as { geometry?: { type: string; coordinates: number[][][] | number[][][][] }; features?: { geometry: { type: string; coordinates: number[][][] | number[][][][] } }[] });
    const g = geom.geometry ?? geom.features?.[0]?.geometry;
    if (!g) return [];
    const polys: number[][][][] =
      g.type === "Polygon" ? [g.coordinates as number[][][]] : (g.coordinates as number[][][][]);

    let sx = 0;
    let sy = 0;
    let n = 0;
    for (const poly of polys) {
      for (const [lng, lat] of poly[0]) {
        sx += lng;
        sy += lat;
        n++;
      }
    }
    const cLng = sx / Math.max(1, n);
    const cLat = sy / Math.max(1, n);
    const cosLat = Math.cos((cLat * Math.PI) / 180);

    const out: string[] = [];
    for (const poly of polys) {
      const ring = poly[0];
      if (ring.length < 3) continue;
      const pts = ring.map(([lng, lat]) => {
        const xm = (lng - cLng) * 111320 * cosLat;
        const ym = -(lat - cLat) * 110540;
        const px = width / 2 + xm / displayMetersPerPixel;
        const py = height / 2 + ym / displayMetersPerPixel;
        return `${px.toFixed(1)},${py.toFixed(1)}`;
      });
      out.push(`M${pts.join("L")}Z`);
    }
    return out;
  }, [width, height, displayMetersPerPixel]);

  if (opacity <= 0.01) return null;

  return (
    <svg
      width={width}
      height={height}
      style={{ position: "absolute", inset: 0, pointerEvents: "none", opacity }}
    >
      {paths.map((d, idx) => (
        <path
          key={idx}
          d={d}
          fill="rgba(56, 189, 248, 0.07)"
          stroke="#38BDF8"
          strokeWidth={2.5}
          strokeDasharray="10 7"
        />
      ))}
    </svg>
  );
};

/** 顶部渐变遮罩，确保左上标题和右上计时器在密集路网上清晰可读。 */
export const TopBottomVignette: React.FC = () => (
  <>
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        height: 180,
        background: "linear-gradient(180deg, rgba(10,14,22,0.86) 0%, rgba(10,14,22,0) 100%)",
        pointerEvents: "none",
      }}
    />
    <div
      style={{
        position: "absolute",
        bottom: 0,
        left: 0,
        right: 0,
        height: 190,
        background: "linear-gradient(0deg, rgba(10,14,22,0.88) 0%, rgba(10,14,22,0) 100%)",
        pointerEvents: "none",
      }}
    />
  </>
);

/** 左上角统一的城市名 + 排名标题卡 */
export const CityTitleBadge: React.FC<{
  rank: number;
  name: string;
  province?: string;
  subtitle?: string;
  accent?: string;
}> = ({ rank, name, province, subtitle, accent = "#FFB020" }) => {
  const frame = useCurrentFrame();
  const op = interpolate(frame, [0, 12], [0, 1], { extrapolateRight: "clamp" });
  const y = interpolate(frame, [0, 12], [14, 0], { extrapolateRight: "clamp" });

  return (
    <div
      style={{
        position: "absolute",
        top: 32,
        left: 44,
        opacity: op,
        transform: `translateY(${y}px)`,
        fontFamily: "'Noto Sans SC', Inter, sans-serif",
        display: "flex",
        flexDirection: "column",
        gap: 6,
      }}
    >
      <div style={{ display: "flex", alignItems: "baseline", gap: 16 }}>
        <span
          style={{
            background: accent,
            color: "#0B0E14",
            fontWeight: 800,
            fontSize: 28,
            padding: "4px 14px",
            borderRadius: 8,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          第 {rank} 名
        </span>
        <span style={{ color: "#FFFFFF", fontSize: 56, fontWeight: 800, letterSpacing: 1 }}>
          {name}
        </span>
        {province && (
          <span style={{ color: "rgba(255,255,255,0.65)", fontSize: 26, fontWeight: 500 }}>
            {province}
          </span>
        )}
      </div>
      {subtitle && (
        <div style={{ color: "rgba(255,255,255,0.78)", fontSize: 24, marginTop: 2 }}>
          {subtitle}
        </div>
      )}
    </div>
  );
};
