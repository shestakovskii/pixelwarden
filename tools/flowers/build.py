"""Paints the flowers behind the page (original artwork, every petal is a formula).

python tools/flowers/build.py   (needs numpy and Pillow)

Each petal is a curved sheet. Its points are lit, dropped on a depth buffer and written
as a small grey picture; web/ui/backdrop/backdrop.js turns that into letters.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

OUT = Path(__file__).resolve().parents[2] / "web" / "ui" / "backdrop" / "flowers.webp"
WIDTH, HEIGHT = 640, 360
SCALE = 2  # painted larger, then made smaller
GOLDEN = np.pi * (3 - np.sqrt(5))
LIGHT = np.array([-0.5, -0.62, 0.6]) / np.linalg.norm([-0.5, -0.62, 0.6])

depth = np.full((HEIGHT * SCALE, WIDTH * SCALE), -1e9)
image = np.zeros_like(depth)
rng = np.random.default_rng(28)


def splat(points, shade):
    column = np.round(points[..., 0] * SCALE).astype(int).ravel()
    row = np.round(points[..., 1] * SCALE).astype(int).ravel()
    z, shade = points[..., 2].ravel(), shade.ravel()
    seen = (column >= 0) & (column < WIDTH * SCALE) & (row >= 0) & (row < HEIGHT * SCALE)
    column, row, z, shade = column[seen], row[seen], z[seen], shade[seen]
    order = np.argsort(z)  # the nearest point is written last
    column, row, z, shade = column[order], row[order], z[order], shade[order]
    front = z >= depth[row, column]
    depth[row[front], column[front]] = z[front]
    image[row[front], column[front]] = shade[front]


def turn(points, tilt, roll):
    ct, st, cr, sr = np.cos(tilt), np.sin(tilt), np.cos(roll), np.sin(roll)
    x, y, z = points[..., 0], points[..., 1], points[..., 2]
    y, z = y * ct - z * st, y * st + z * ct
    return np.stack([x * cr - y * sr, x * sr + y * cr, z], axis=-1)


def flower(centre, size, petals, length, width, opening, curl, cup, ruffle, tilt, roll, tone, pointed=0.0, level=0.0):
    """length, width, opening, curl: functions of 0 (inner petal) to 1 (outer petal)."""
    steps = int(size * SCALE * 1.5)
    u, v = np.meshgrid(np.linspace(0, 1, steps), np.linspace(-1, 1, steps), indexing="ij")
    for number in range(petals):
        t = (number + 0.5) / petals
        around = number * GOLDEN + rng.normal(0, 0.12)
        long = length(t) * size * rng.uniform(0.9, 1.08)
        wide = width(t) * size * rng.uniform(0.9, 1.1)
        # The middle line of the petal leaves the heart at one angle and bends to another.
        angle = opening(t) + curl(t) * u + rng.normal(0, 0.05)
        step = long / (steps - 1)
        out = np.cumsum(np.sin(angle), axis=0) * step + size * 0.03
        up = np.cumsum(np.cos(angle), axis=0) * step
        blunt = 5 - 2.6 * pointed  # how round the tip is
        notch = 1 + 0.035 * np.sin(v * 7 + number) * (1 - pointed)
        profile = np.clip(u * 1.02, 0, 1) ** 0.6 * np.clip(1 - np.clip(u, 0, 1) ** blunt, 0, 1) ** (1 / 2.4) * notch
        across = v * wide * profile
        phase = rng.uniform(0, 6.28, 3)
        wave = np.sin(v * 5 + phase[0]) + 0.6 * np.sin(v * 9 + phase[1]) + 0.4 * np.sin(v * 15 + phase[2])
        lift = cup * wide * v ** 2 * profile + ruffle * size * wave * u ** 3 * 0.5
        out = out - lift * np.cos(angle) + ruffle * size * wave * u ** 6 * 0.6
        up = up + lift * np.sin(angle)
        c, s = np.cos(around), np.sin(around)
        points = np.stack([out * c - across * s, out * s + across * c, up], axis=-1)
        points = turn(points, tilt, roll)
        normal = np.cross(np.gradient(points, axis=0), np.gradient(points, axis=1))
        normal /= np.maximum(np.linalg.norm(normal, axis=-1, keepdims=True), 1e-9)
        normal *= np.sign(normal[..., 2:3] + 1e-9)
        light = np.clip(normal @ LIGHT, 0, 1)
        veins = 0.5 + 0.5 * np.sin(v * 22 + phase[0])
        shade = 0.05 + 0.75 * light ** 1.3
        shade *= 0.22 + 0.78 * np.clip(u * 1.25, 0, 1) ** 1.1  # dark towards the heart
        shade *= 0.9 + 0.1 * veins
        shade += 0.22 * np.clip((np.abs(v) - 0.86) / 0.14, 0, 1) * u  # a bright edge
        shade += 0.2 * np.clip((u - 0.93) / 0.07, 0, 1)
        shade *= tone * rng.uniform(0.85, 1.08)
        points[..., 0] += centre[0]
        points[..., 1] += centre[1]
        points[..., 2] += level
        splat(points, np.clip(shade, 0, 1))


def leaf(start, angle, size, tone, level):
    steps = int(size * SCALE * 1.4)
    u, v = np.meshgrid(np.linspace(0, 1, steps), np.linspace(-1, 1, steps), indexing="ij")
    bend = angle + 0.5 * u * rng.choice([-1, 1])
    x, y = np.cumsum(np.cos(bend), axis=0) * size / steps, np.cumsum(np.sin(bend), axis=0) * size / steps
    across = v * size * 0.24 * np.sin(np.pi * u ** 0.75) * (1 + 0.05 * np.sin(u * 60))
    points = np.stack([start[0] + x - across * np.sin(bend), start[1] + y + across * np.cos(bend), level - np.abs(v) * 3], axis=-1)
    veins = np.clip(np.sin((u * 10 - np.abs(v) * 2.4) * np.pi) * 3 - 2, 0, 1)
    shade = tone * (0.22 + 0.3 * (v > 0) + 0.45 * veins + 0.5 * (np.abs(v) < 0.05))
    splat(points, shade)


def peony(centre, size, tone, tilt=0.55, roll=0.0, level=0.0):
    flower(centre, size, 74, lambda t: 0.3 + 0.7 * t, lambda t: 0.16 + 0.24 * t, lambda t: 0.15 + 0.95 * t ** 1.2,
           lambda t: -0.55 + 1.05 * t, 0.5, 0.06, tilt, roll, tone, level=level)


def chrysanthemum(centre, size, tone, tilt=0.4, roll=0.0, level=0.0):
    flower(centre, size, 210, lambda t: 0.2 + 0.86 * t, lambda t: 0.05 + 0.055 * t, lambda t: 0.1 + 1.2 * t,
           lambda t: -1.5 + 0.7 * t, 1.0, 0.0, tilt, roll, tone, pointed=0.5, level=level)


def rose(centre, size, tone, tilt=0.6, roll=0.0, level=0.0):
    flower(centre, size, 34, lambda t: 0.5 + 0.42 * t, lambda t: 0.24 + 0.34 * t, lambda t: 0.02 + 0.75 * t ** 1.5,
           lambda t: 0.0 + 1.1 * t, 0.75, 0.018, tilt, roll, tone, level=level)


for spot, angle, size, tone in [
    ((300, 150), 2.7, 90, 0.5), ((330, 230), 1.9, 95, 0.55), ((420, 130), -0.9, 80, 0.5), ((480, 300), 0.4, 90, 0.5),
    ((560, 180), 0.2, 85, 0.45), ((120, 250), 2.4, 95, 0.5), ((160, 320), 0.3, 90, 0.5), ((60, 90), -0.8, 80, 0.4),
    ((210, 60), -2.4, 80, 0.45), ((520, 60), -1.2, 70, 0.4), ((400, 300), 2.2, 90, 0.5), ((620, 330), -2.2, 80, 0.45),
    ((20, 200), 1.3, 80, 0.4), ((250, 330), -0.4, 80, 0.45),
]:
    leaf(spot, angle, size, tone, -400)

peony((228, 122), 112, 1.0, roll=0.3)
chrysanthemum((470, 232), 108, 0.95, roll=-0.4, level=30)
rose((566, 78), 76, 0.8, tilt=0.5, roll=0.8, level=-60)
rose((92, 276), 88, 0.8, tilt=0.55, roll=-0.6, level=-60)
peony((318, 318), 58, 0.7, tilt=0.8, roll=1.6, level=-90)
chrysanthemum((40, 60), 62, 0.6, tilt=0.6, level=-120)
rose((404, 62), 44, 0.6, tilt=0.8, roll=2.0, level=-120)
peony((612, 318), 60, 0.65, tilt=0.7, roll=2.5, level=-120)

# Pollen in the dark places.
dark = depth < -1e8
image[dark & (rng.random(image.shape) > 0.9975)] = 0.5
picture = Image.fromarray((np.clip(image, 0, 1) ** 0.85 * 255).astype(np.uint8))
picture = picture.filter(ImageFilter.MaxFilter(3)).resize((WIDTH, HEIGHT), Image.LANCZOS)
OUT.parent.mkdir(parents=True, exist_ok=True)
picture.save(OUT, quality=72, method=6)
print(OUT.name, OUT.stat().st_size, "bytes")
