import { geoPath } from "d3-geo";
import ranking from "../src/data/ranking.json";
import { projectionAround } from "../src/geo/projection";
const c = (ranking as any).cities.find((x:any)=>x.adcode==="510100");
const p = projectionAround(c.lng,c.lat,1,820,640);
const f = {type:"Feature",properties:{},geometry:c.polygon_render};
console.log("city bounds", geoPath(p).bounds(f as any));
console.log("sphere bounds", geoPath(p).bounds({type:"Sphere"} as any));
