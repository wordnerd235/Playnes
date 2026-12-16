"""Wall textures for the photo map's buildings (see photo_buildings.py): a few made-up, repeating
wall patterns, mostly white so each building's own colour tints them, with windows that stay
dark. Each covers a fixed number of metres (FACADES), so windows come out the right size on
every building.

Usage: python scripts/world/photo_textures.py <out>   (writes <out>/tex/*.jpg)
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image

S = 256  # pixels per texture side

# name: (metres across, metres up) covered by one copy of the texture.
FACADES = {
    "glass": (12.0, 12.0),  # curtain-wall towers: 4 bays x 4 floors of 3 m
    "office": (12.0, 15.0),  # stone/concrete offices with punched windows: 4 x 4 floors of 3.75 m
    "brick": (12.0, 12.0),  # apartment blocks and rowhouses: 4 x 4 floors of 3 m
    "house": (8.0, 6.0),  # houses with siding: 2 windows x 2 floors
    "industrial": (16.0, 8.0),  # warehouses and factories: metal panels, a strip of high windows
}

rng = np.random.default_rng(7)


def noise(scale=6.0):
    return rng.normal(0, scale, (S, S, 1))


def window(img, x0, y0, w, h, glass=(58, 66, 76), frame=(235, 235, 232), fw=2):
    img[y0 - fw : y0 + h + fw, x0 - fw : x0 + w + fw] = frame
    g = np.array(glass, np.float32)
    shade = np.linspace(1.15, 0.85, h)[:, None, None]  # sky reflection fading down the pane
    img[y0 : y0 + h, x0 : x0 + w] = np.clip(g * shade * rng.uniform(0.85, 1.2), 0, 255)


def glass():
    img = np.zeros((S, S, 3), np.float32)
    cell = S // 4
    for fy in range(4):
        for bx in range(4):
            tint = np.array([118, 142, 160]) * rng.uniform(0.85, 1.12)
            y0, x0 = fy * cell, bx * cell
            grad = np.linspace(1.1, 0.8, cell)[:, None, None]
            img[y0 : y0 + cell, x0 : x0 + cell] = tint * grad
            img[y0 + cell - 10 : y0 + cell, x0 : x0 + cell] = (200, 204, 206)  # floor slab band
            img[y0 : y0 + cell, x0 : x0 + 3] = (222, 224, 226)  # mullion
            img[y0 : y0 + cell, x0 + cell // 2 - 1 : x0 + cell // 2 + 1] = (190, 196, 200)
    return img


def office():
    img = np.full((S, S, 3), 236, np.float32) + noise(4)
    cell = S // 4
    for fy in range(4):
        for bx in range(4):
            window(img, bx * cell + 15, fy * cell + 12, 34, 36, frame=(210, 208, 204))
            img[fy * cell + 50 : fy * cell + 53, bx * cell + 12 : bx * cell + 52] = 200  # sill
    return img


def brick():
    img = np.full((S, S, 3), 228, np.float32) + noise(10)
    for y in range(0, S, 4):  # mortar lines
        img[y] *= 0.86
    for y in range(0, S, 8):
        off = 0 if (y // 4) % 2 == 0 else 6
        for x in range(off, S, 12):
            img[y : y + 4, x] *= 0.88
    cell = S // 4
    for fy in range(4):
        for bx in range(4):
            x0, y0 = bx * cell + 20, fy * cell + 14
            img[y0 - 5 : y0 - 1, x0 - 3 : x0 + 27] = 246  # lintel
            window(img, x0, y0, 24, 34, glass=(50, 56, 64))
    return img


def house():
    img = np.full((S, S, 3), 240, np.float32) + noise(3)
    for y in range(0, S, 8):  # siding boards
        img[y : y + 2] *= 0.84
    cell = S // 2
    for fy in range(2):
        for bx in range(2):
            x0, y0 = bx * cell + 46, fy * cell + 34
            window(img, x0, y0, 36, 48, glass=(64, 72, 80), frame=(250, 250, 250), fw=4)
            img[y0 + 22 : y0 + 25, x0 : x0 + 36] = 250  # glazing bar
    return img


def industrial():
    img = np.full((S, S, 3), 232, np.float32) + noise(3)
    for x in range(0, S, 6):  # corrugated panels
        img[:, x : x + 2] *= 0.86
    for bx in range(8):  # high strip windows
        window(img, bx * 32 + 6, 24, 20, 12, glass=(80, 90, 98), frame=(215, 215, 212), fw=1)
    img[S - 6 :] *= 0.8  # plinth
    return img


def main():
    out = Path(sys.argv[1]) / "tex"
    out.mkdir(parents=True, exist_ok=True)
    for name, fn in [("glass", glass), ("office", office), ("brick", brick), ("house", house), ("industrial", industrial)]:
        img = Image.fromarray(np.clip(fn(), 0, 255).astype(np.uint8))
        img.save(out / f"{name}.jpg", "JPEG", quality=90)
    print("textures in", out)


if __name__ == "__main__":
    main()
