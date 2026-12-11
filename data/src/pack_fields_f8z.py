"""Pack 24-hour 16-bit travel-time field PNGs per origin into a single
temporal-delta + gzipped 8-bit (15s precision) binary file (.f8z).

Format of <origin_id>.f8z:
  gzip stream of uint8 array with shape (24, grid_size, grid_size):
    - hour 0: raw uint8 where 0..240 = 0..3600s (step 15s), 255 = unreachable
    - hour h (1..23): (frame[h] - frame[h - 1]) & 0xFF
"""
from __future__ import annotations

import argparse
import gzip
import json
from pathlib import Path

import numpy as np
from PIL import Image


def pack_city(city_dir: Path, remove_png: bool = False) -> None:
    manifest_path = city_dir / "manifest.json"
    fields_dir = city_dir / "fields"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    grid_size = int(manifest.get("grid_size", 384))
    origins = manifest["origins"]

    total_png_bytes = 0
    total_f8z_bytes = 0

    for origin in origins:
        oid = origin["id"]
        png_paths = [fields_dir / f"{oid}_{h:02d}.png" for h in range(24)]
        missing = [p.name for p in png_paths if not p.exists()]
        if missing:
            raise FileNotFoundError(f"Origin {oid} missing PNGs: {missing[:5]}")

        frames = np.empty((24, grid_size, grid_size), dtype=np.uint8)
        for h, p in enumerate(png_paths):
            total_png_bytes += p.stat().st_size
            arr = np.array(Image.open(p))
            if arr.shape[0] != grid_size or arr.shape[1] != grid_size:
                raise ValueError(f"{p.name}: expected {grid_size}x{grid_size}, got {arr.shape}")
            r = arr[..., 0].astype(np.int32)
            g = arr[..., 1].astype(np.int32)
            sec = r * 256 + g
            q = np.where(r == 255, 255, np.clip(np.round(sec / 15.0), 0, 240)).astype(np.uint8)
            frames[h] = q

        delta = np.empty_like(frames)
        delta[0] = frames[0]
        delta[1:] = (frames[1:].astype(np.int16) - frames[:-1].astype(np.int16)) & 0xFF

        compressed = gzip.compress(delta.tobytes(), compresslevel=9, mtime=0)
        out_path = fields_dir / f"{oid}.bin"
        out_path.write_bytes(compressed)
        total_f8z_bytes += len(compressed)

        # Round-trip verification
        raw = np.frombuffer(gzip.decompress(compressed), dtype=np.uint8).reshape(24, grid_size, grid_size).copy()
        for h in range(1, 24):
            raw[h] = (raw[h - 1].astype(np.uint16) + raw[h].astype(np.uint16)) & 0xFF
        if not np.array_equal(raw, frames):
            raise RuntimeError(f"Round-trip verification failed for {oid}")

        if remove_png:
            for p in png_paths:
                p.unlink()

    ratio = (1.0 - total_f8z_bytes / max(1, total_png_bytes)) * 100.0
    print(
        f"Packed {len(origins)} origins ({len(origins) * 24} frames): "
        f"{total_png_bytes / 1024 / 1024:.2f} MB -> {total_f8z_bytes / 1024 / 1024:.2f} MB "
        f"(-{ratio:.1f}%)"
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("city_dir", type=Path, default=Path("web/data/beijing"), nargs="?")
    parser.add_argument("--remove-png", action="store_true", help="Delete source PNGs after verified pack")
    args = parser.parse_args()
    pack_city(args.city_dir, remove_png=args.remove_png)


if __name__ == "__main__":
    main()
