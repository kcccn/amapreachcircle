import { geoPath, geoCentroid } from "d3-geo";
import sh from "../src/data/shanghai_boundary.json";
import { projectionAround } from "../src/geo/projection";
const [ln,la]=geoCentroid(sh as any);
const p=projectionAround(ln,la,15277,700,400);
const g=(sh as any).geometry;
for (const poly of g.coordinates) {
  const f={type:"Feature",properties:{},geometry:{type:"Polygon",coordinates:poly}};
  console.log(geoPath(p).bounds(f as any));
}
