import manifestJson from "../data/beijing_manifest.json";
import type { BeijingManifest, Origin } from "./types";

export const MANIFEST = manifestJson as unknown as BeijingManifest;

export function originById(id: string): Origin {
  const o = MANIFEST.origins.find((x) => x.id === id);
  if (!o) throw new Error(`origin ${id} not found`);
  return o;
}
