"""Petals, leaves and flowers made of formulas; build.py and garden.py paint with them (original artwork).

Each petal is a curved sheet. Its points are lit, dropped on a depth buffer and written as a small grey picture.
"""
import numpy as np
from PIL import Image, ImageFilter

SCALE = 2
GOLDEN = np.pi * (3 - np.sqrt(5))
LIGHT = np.array([-0.5, -0.62, 0.6]) / np.linalg.norm([-0.5, -0.62, 0.6])


def turn(points, tilt, roll):
    ct, st, cr, sr = np.cos(tilt), np.sin(tilt), np.cos(roll), np.sin(roll)
    x, y, z = points[..., 0], points[..., 1], points[..., 2]
    y, z = y * ct - z * st, y * st + z * ct
    return np.stack([x * cr - y * sr, x * sr + y * cr, z], axis=-1)


class Painting:
    """A depth buffer and a grey picture of the same size, painted larger and then made smaller."""

    def __init__(self, width, height, seed):
        self.width, self.height = width, height
        self.depth = np.full((height * SCALE, width * SCALE), -1e9)
        self.image = np.zeros_like(self.depth)
        self.rng = np.random.default_rng(seed)

    def splat(self, points, shade):
        column = np.round(points[..., 0] * SCALE).astype(int).ravel()
        row = np.round(points[..., 1] * SCALE).astype(int).ravel()
        z, shade = points[..., 2].ravel(), shade.ravel()
        seen = (column >= 0) & (column < self.width * SCALE) & (row >= 0) & (row < self.height * SCALE)
        column, row, z, shade = column[seen], row[seen], z[seen], shade[seen]
        order = np.argsort(z)  # the nearest point is written last
        column, row, z, shade = column[order], row[order], z[order], shade[order]
        front = z >= self.depth[row, column]
        self.depth[row[front], column[front]] = z[front]
        self.image[row[front], column[front]] = shade[front]

    def flower(self, centre, size, petals, length, width, opening, curl, cup, ruffle, tilt, roll, tone, pointed=0.0, level=0.0):
        """length, width, opening, curl: functions of 0 (inner petal) to 1 (outer petal)."""
        steps = int(size * SCALE * 1.5)
        u, v = np.meshgrid(np.linspace(0, 1, steps), np.linspace(-1, 1, steps), indexing="ij")
        for number in range(petals):
            t = (number + 0.5) / petals
            around = number * GOLDEN + self.rng.normal(0, 0.12)
            long = length(t) * size * self.rng.uniform(0.9, 1.08)
            wide = width(t) * size * self.rng.uniform(0.9, 1.1)
            # The middle line of the petal leaves the heart at one angle and bends to another.
            angle = opening(t) + curl(t) * u + self.rng.normal(0, 0.05)
            step = long / (steps - 1)
            out = np.cumsum(np.sin(angle), axis=0) * step + size * 0.03
            up = np.cumsum(np.cos(angle), axis=0) * step
            blunt = 5 - 2.6 * pointed  # how round the tip is
            notch = 1 + 0.035 * np.sin(v * 7 + number) * (1 - pointed)
            profile = np.clip(u * 1.02, 0, 1) ** 0.6 * np.clip(1 - np.clip(u, 0, 1) ** blunt, 0, 1) ** (1 / 2.4) * notch
            across = v * wide * profile
            phase = self.rng.uniform(0, 6.28, 3)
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
            shade *= tone * self.rng.uniform(0.85, 1.08)
            points[..., 0] += centre[0]
            points[..., 1] += centre[1]
            points[..., 2] += level
            self.splat(points, np.clip(shade, 0, 1))

    def leaf(self, start, angle, size, tone, level):
        steps = int(size * SCALE * 1.4)
        u, v = np.meshgrid(np.linspace(0, 1, steps), np.linspace(-1, 1, steps), indexing="ij")
        bend = angle + 0.5 * u * self.rng.choice([-1, 1])
        x, y = np.cumsum(np.cos(bend), axis=0) * size / steps, np.cumsum(np.sin(bend), axis=0) * size / steps
        across = v * size * 0.24 * np.sin(np.pi * u ** 0.75) * (1 + 0.05 * np.sin(u * 60))
        points = np.stack([start[0] + x - across * np.sin(bend), start[1] + y + across * np.cos(bend), level - np.abs(v) * 3], axis=-1)
        veins = np.clip(np.sin((u * 10 - np.abs(v) * 2.4) * np.pi) * 3 - 2, 0, 1)
        shade = tone * (0.22 + 0.3 * (v > 0) + 0.45 * veins + 0.5 * (np.abs(v) < 0.05))
        self.splat(points, shade)

    def peony(self, centre, size, tone, tilt=0.55, roll=0.0, level=0.0):
        self.flower(centre, size, 74, lambda t: 0.3 + 0.7 * t, lambda t: 0.16 + 0.24 * t, lambda t: 0.15 + 0.95 * t ** 1.2,
               lambda t: -0.55 + 1.05 * t, 0.5, 0.06, tilt, roll, tone, level=level)

    def chrysanthemum(self, centre, size, tone, tilt=0.4, roll=0.0, level=0.0):
        self.flower(centre, size, 210, lambda t: 0.2 + 0.86 * t, lambda t: 0.05 + 0.055 * t, lambda t: 0.1 + 1.2 * t,
               lambda t: -1.5 + 0.7 * t, 1.0, 0.0, tilt, roll, tone, pointed=0.5, level=level)

    def rose(self, centre, size, tone, tilt=0.6, roll=0.0, level=0.0):
        self.flower(centre, size, 34, lambda t: 0.5 + 0.42 * t, lambda t: 0.24 + 0.34 * t, lambda t: 0.02 + 0.75 * t ** 1.5,
               lambda t: 0.0 + 1.1 * t, 0.75, 0.018, tilt, roll, tone, level=level)

    def save(self, path, pollen=0.9975):
        # Pollen in the dark places.
        dark = self.depth < -1e8
        self.image[dark & (self.rng.random(self.image.shape) > pollen)] = 0.5
        picture = Image.fromarray((np.clip(self.image, 0, 1) ** 0.85 * 255).astype(np.uint8))
        picture = picture.filter(ImageFilter.MaxFilter(3)).resize((self.width, self.height), Image.LANCZOS)
        path.parent.mkdir(parents=True, exist_ok=True)
        picture.save(path, quality=72, method=6)
        print(path.name, path.stat().st_size, "bytes")
