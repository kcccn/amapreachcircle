import { geoPath } from "d3-geo";
import sh from "../src/data/shanghai_boundary.json";
import { projectionAround } from "../src/geo/projection";
const p = projectionAround(113.08, 22.58, 6000, 700, 400);
console.log("bounds", geoPath(p).bounds(sh as any));
console.log("len", (geoPath(p)(sh as any)||"").length);
