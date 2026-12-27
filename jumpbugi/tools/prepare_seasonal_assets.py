"""Prepare small render copies of the supplied v2 artwork; leave sources intact.

Run from the project root: python tools/prepare_seasonal_assets.py
Pillow is the same image utility used by the existing asset tooling.
"""

from pathlib import Path

from PIL import Image


ASSET_DIR = Path(__file__).resolve().parents[1] / "web" / "assets" / "v2"
# Use the visible alpha contour, rather than the wide, almost transparent glow.
# The monsoon's lower crop is its puddle. Moving rain is drawn by the game loop.
ARTWORK = {
    "spring_cold_wind": ((139, 205, 1564, 656), (440, 140)),
    "spring_updraft": ((182, 252, 815, 1309), (132, 220)),
    "spring_rain_puddle": ((155, 279, 2018, 486), (260, 30)),
    "heat_icon": ((461, 170, 1080, 837), (64, 70)),
    "summer_monsoon": ((249, 620, 1267, 850), (260, 60)),
    "autumn_leaf_pile": ((107, 162, 1632, 758), (240, 94)),
    "autumn_wind": ((153, 56, 2015, 647), (440, 140)),
    "ice_patch": ((196, 240, 1952, 506), (280, 44)),
    "winter_wind": ((148, 72, 2031, 652), (440, 136)),
}


def main():
    output = ASSET_DIR / "runtime"
    output.mkdir(exist_ok=True)
    total = 0
    for name, (crop, size) in ARTWORK.items():
        with Image.open(ASSET_DIR / f"{name}.png") as source:
            image = source.convert("RGBA").crop(crop)
            image.thumbnail(size, Image.Resampling.LANCZOS)
            target = output / f"{name}.png"
            image.save(target, optimize=True)
            total += target.stat().st_size
            print(f"{target.name}: {image.width}x{image.height}")
    print(f"Total: {total:,} bytes; source images preserved")


if __name__ == "__main__":
    main()
