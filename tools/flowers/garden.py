"""Paints the garden at the end of the page: a meadow that grows from the lower edge.

python tools/flowers/garden.py   (needs numpy and Pillow)

web/ui/backdrop/garden.js turns the picture into letters.
"""
from pathlib import Path

import numpy as np

from petals import SCALE, Painting

OUT = Path(__file__).resolve().parents[2] / "web" / "ui" / "backdrop" / "garden.webp"
WIDTH, HEIGHT = 960, 240

painting = Painting(WIDTH, HEIGHT, seed=7)
rng = painting.rng


def blade(x, height, lean, width, tone, level):
    """A blade of grass or a stem: it starts under the edge, bends to one side and gets thin."""
    steps = int(height * SCALE * 1.5)
    u, v = np.meshgrid(np.linspace(0, 1, steps), np.linspace(-1, 1, 9), indexing="ij")
    across = v * width * (1 - u) ** 0.6
    points = np.stack([x + lean * u ** 2 + across, HEIGHT + 4 - height * u, level - np.abs(v)], axis=-1)
    painting.splat(points, tone * (0.25 + 0.75 * u) * (1 - 0.35 * (v > 0.2)))
    return x + lean, HEIGHT + 4 - height


def stem(x, height, lean, tone, level):
    top = blade(x, height, lean, 1.6, tone, level)
    for share in rng.uniform(0.25, 0.7, 2):
        side = rng.choice([-1, 1])
        at = (x + lean * share ** 2, HEIGHT + 4 - height * share)
        painting.leaf(at, -np.pi / 2 + side * rng.uniform(0.6, 1.1), rng.uniform(22, 34), tone * 0.8, level - 2)
    return top


# Far away: thin grass, dark and dense.
for x in np.linspace(-10, WIDTH + 10, 420):
    hill = 46 + 16 * np.sin(x / 90) + 12 * np.sin(x / 37 + 1)
    blade(x + rng.normal(0, 3), hill * rng.uniform(0.6, 1.3), rng.normal(0, 14), rng.uniform(1, 2), rng.uniform(0.2, 0.42), -300)

# The flowers: x, height of the stem, kind, size, brightness.
for x, height, kind, size, tone in [
    (38, 128, "peony", 34, 0.9), (92, 78, "rose", 26, 0.8), (150, 166, "chrysanthemum", 32, 0.95), (205, 98, "peony", 27, 0.75),
    (262, 136, "rose", 31, 0.9), (318, 72, "chrysanthemum", 24, 0.75), (366, 112, "peony", 30, 0.85), (428, 86, "rose", 25, 0.8),
    (486, 148, "chrysanthemum", 33, 0.9), (548, 92, "peony", 27, 0.8), (602, 124, "rose", 30, 0.9), (658, 74, "chrysanthemum", 24, 0.75),
    (706, 160, "peony", 36, 1.0), (764, 100, "rose", 27, 0.8), (818, 138, "chrysanthemum", 31, 0.9), (872, 84, "peony", 26, 0.8),
    (924, 178, "rose", 33, 0.95),
]:
    level = float(size)
    top = stem(x, height, rng.normal(0, 12), 0.6, level - 60)
    getattr(painting, kind)(top, size, tone, tilt=rng.uniform(0.7, 1.05), roll=rng.uniform(-0.5, 0.5), level=level)

# In front: broad leaves and long grass along the edge.
for x in np.linspace(0, WIDTH, 34):
    painting.leaf((x + rng.normal(0, 8), HEIGHT + 6), -np.pi / 2 + rng.normal(0, 0.5), rng.uniform(34, 62), rng.uniform(0.45, 0.7), 80)
for x in np.linspace(-5, WIDTH + 5, 150):
    blade(x + rng.normal(0, 4), rng.uniform(26, 74), rng.normal(0, 18), rng.uniform(1.2, 2.4), rng.uniform(0.4, 0.75), 100)

painting.save(OUT, pollen=0.9992)
