"""Split the supplied five yaw poses into aligned web render copies.

Run from the project root: python -B tools/prepare_parry_assets.py
The original PNGs are read only. Pillow is a build tool, not a web dependency.
"""

from hashlib import sha256
import json
from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
SOURCES = {
    "base": WEB / "assets" / "패링기본.png",
    "sheet": WEB / "assets" / "패링회전.png",
}
OUTPUT = WEB / "assets" / "parry"
WIDTH, HEIGHT = 126, 64
TRIM_ALPHA = 8
MASK_ALPHA = 128
# Cell edges lie in the transparent gaps; the poses do not have equal widths.
# Their visible widths are approximately 424, 385, 340, 384 and 424 source px.
SHEET_CELL_EDGES = (0, 477, 895, 1276, 1698, 2172)


def alpha_box(image, threshold):
    return image.getchannel("A").point(lambda value: 255 if value >= threshold else 0).getbbox()


def trim(image):
    box = alpha_box(image, TRIM_ALPHA)
    if not box:
        raise ValueError("A parry pose has no visible alpha contour")
    return image.crop(box), box


def align(pose, scale):
    resized = pose.resize((round(pose.width * scale), round(pose.height * scale)),
                          Image.Resampling.LANCZOS)
    # Align the solid contour, rather than different soft glow margins. Every
    # pose keeps the same image scale, center and floor after resampling.
    box = alpha_box(resized, MASK_ALPHA)
    if not box:
        raise ValueError("A resized parry pose has no solid contour")
    left = round(WIDTH / 2 - (box[0] + box[2]) / 2)
    top = HEIGHT - box[3]
    canvas = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    canvas.alpha_composite(resized, (left, top))
    solid = alpha_box(canvas, MASK_ALPHA)
    if solid[3] != HEIGHT or abs((solid[0] + solid[2]) / 2 - WIDTH / 2) > 0.5:
        raise ValueError("Parry pose lost its common center or floor")
    return canvas


def mask_data(frames):
    # One stable collider for all five yaw angles, excluding the faint glow.
    alphas = [frame.getchannel("A") for frame in frames]
    return {"width": WIDTH, "height": HEIGHT, "rows": [
        "".join("1" if any(alpha.getpixel((x, y)) >= MASK_ALPHA for alpha in alphas)
                else "0" for x in range(WIDTH))
        for y in range(HEIGHT)
    ]}


def ground_offset():
    manifest = json.loads((WEB / "assets" / "manifest.json").read_text(encoding="utf-8"))
    bottoms = [max(y for y, row in enumerate(frame["mask"]["rows"]) if "1" in row) + 1
               for frame in manifest["player"]["frames"]]
    if len(set(bottoms)) != 1:
        raise ValueError("Running frames do not share one solid foot height")
    return bottoms[0]


def main():
    before = {name: sha256(path.read_bytes()).hexdigest() for name, path in SOURCES.items()}
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with Image.open(SOURCES["sheet"]) as source:
        source = source.convert("RGBA")
        if source.width != SHEET_CELL_EDGES[-1]:
            raise ValueError("The supplied sprite sheet dimensions changed")
        poses, crops = [], []
        for left, right in zip(SHEET_CELL_EDGES, SHEET_CELL_EDGES[1:]):
            pose, box = trim(source.crop((left, 0, right, source.height)))
            poses.append(pose)
            crops.append([left + box[0], box[1], left + box[2], box[3]])
    scale = HEIGHT / max(pose.height for pose in poses)
    frames = [align(pose, scale) for pose in poses]
    paths = []
    for index, frame in enumerate(frames):
        target = OUTPUT / f"{index}.png"
        frame.save(target, optimize=True)
        paths.append({"file": target.relative_to(WEB).as_posix()})
    with Image.open(SOURCES["base"]) as source:
        pose, _ = trim(source.convert("RGBA"))
        base = align(pose, HEIGHT / pose.height)
    base_path = OUTPUT / "base.png"
    base.save(base_path, optimize=True)
    manifest = {
        "width": WIDTH, "height": HEIGHT, "groundOffset": ground_offset(),
        "frames": paths, "base": {"file": base_path.relative_to(WEB).as_posix()},
        "mask": mask_data(frames),
        "source": {"sheetCrops": crops, "trimAlpha": TRIM_ALPHA,
                   "maskAlpha": MASK_ALPHA, "uniformScale": scale,
                   "sha256": before},
    }
    (OUTPUT / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False,
                                                     separators=(",", ":")) + "\n", encoding="utf-8")
    if before != {name: sha256(path.read_bytes()).hexdigest() for name, path in SOURCES.items()}:
        raise RuntimeError("Original parry artwork changed during preparation")
    print(json.dumps({"frames": len(frames), "width": WIDTH, "height": HEIGHT,
                      "groundOffset": manifest["groundOffset"],
                      "bytes": sum(path.stat().st_size for path in OUTPUT.iterdir()),
                      "source_preserved": True}))


if __name__ == "__main__":
    main()
