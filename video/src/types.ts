export type City = {
  adcode: string;
  name: string;
  province: string;
  region: "东部" | "中部" | "西部" | "东北";
  lng: number;
  lat: number;
  area_km2: number;
  rank: number;
  rank_in_province: number;
  clipped_ratio: number;
  is_capital: boolean;
  is_municipality: boolean;
  polygon_render: {
    type: "Polygon" | "MultiPolygon";
    coordinates: number[][][] | number[][][][];
  };
};

export type Ranking = {
  meta: Record<string, unknown>;
  cities: City[];
};
