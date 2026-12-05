"""Head-and-ears mask from the hachiware normal sprite.

Whiskers are the short side spurs beside the cheeks. Everything else in the
alpha (ears, head, chin) stays. The result is a CSS mask for the color tabs.
"""

from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "public/cats/cat-normal-128.webp"
TARGET = ROOT / "public/cats/head-silhouette.png"


def main() -> None:
    image = Image.open(SOURCE).convert("RGBA")
    alpha = np.array(image)[:, :, 3] > 40
    cheek = alpha[68:86]
    xs = np.where(cheek)[1]
    left, right = int(xs.min()), int(xs.max())
    mask = alpha.copy()
    for y in range(86, min(115, mask.shape[0])):
        row = np.where(mask[y])[0]
        if row.size == 0:
            continue
        if row.min() < left or row.max() > right:
            mask[y, :left] = False
            mask[y, right + 1 :] = False
    mask = largest(mask)
    ys, xs = np.where(mask)
    crop = mask[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1]
    out = np.zeros((*crop.shape, 4), np.uint8)
    out[crop] = (255, 255, 255, 255)
    Image.fromarray(out).save(TARGET)
    print(f"wrote {TARGET} {crop.shape[1]}x{crop.shape[0]}")


def largest(mask: np.ndarray) -> np.ndarray:
    seen = np.zeros(mask.shape, dtype=bool)
    height, width = mask.shape
    best: list[tuple[int, int]] = []
    for y in range(height):
        for x in range(width):
            if not mask[y, x] or seen[y, x]:
                continue
            stack = [(y, x)]
            seen[y, x] = True
            cells: list[tuple[int, int]] = []
            while stack:
                cy, cx = stack.pop()
                cells.append((cy, cx))
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < height and 0 <= nx < width and mask[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        stack.append((ny, nx))
            if len(cells) > len(best):
                best = cells
    out = np.zeros(mask.shape, dtype=bool)
    for y, x in best:
        out[y, x] = True
    return out


if __name__ == "__main__":
    main()
