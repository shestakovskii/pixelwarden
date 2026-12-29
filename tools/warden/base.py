"""What the clothes of the PixelWarden are made with: one grid, simple solids, and his body, which they are cut to fit.

The warden himself is not made here: web/ui/warden/figure.js makes him from a list of numbers.
"""
import json
import re
from pathlib import Path

import numpy as np

WARDEN = Path(__file__).resolve().parents[2] / "web" / "ui" / "warden"
LOWEST = -62  # below the edge of every picture

# Tone numbers. web/ui/warden/palette.js gives them colours in the same order.
TONES = [
    "badge", "hat", "hatBand", "frame", "lens", "metal", "scarf", "scarfStripe",
    "tux", "satin", "shirt", "space", "spaceTrim", "light", "gold",
]
T = {name: number for number, name in enumerate(TONES)}

x, y, z = np.meshgrid(
    np.arange(-42, 43), np.arange(-70, 48), np.arange(-28, 38), indexing="ij"
)
x, y, z = (axis.astype(np.float64) for axis in (x, y, z))
ax = np.abs(x)
noise = np.random.default_rng(9).random(x.shape)


def blob(cx, cy, cz, rx, ry, rz, power=2.0, mirror=False):
    """A solid ellipsoid; power above 2 makes it squarer."""
    px = ax if mirror else x
    out = np.zeros(x.shape, bool)
    # Only the box around it is looked at: powers are slow.
    box = (np.abs(px - cx) <= rx) & (np.abs(y - cy) <= ry) & (np.abs(z - cz) <= rz)
    out[box] = (
        np.abs((px[box] - cx) / rx) ** power
        + np.abs((y[box] - cy) / ry) ** power
        + np.abs((z[box] - cz) / rz) ** power
    ) <= 1
    return out


def rod(start, end, r0, r1, mirror=False):
    """A solid capsule whose radius goes from r0 to r1."""
    px = ax if mirror else x
    a, b = np.array(start, float), np.array(end, float)
    d = b - a
    t = ((px - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / (d @ d)
    t = np.clip(t, 0, 1)
    gap = (px - a[0] - t * d[0]) ** 2 + (y - a[1] - t * d[1]) ** 2 + (z - a[2] - t * d[2]) ** 2
    return gap <= (r0 + (r1 - r0) * t) ** 2


def shift(solid, dx, dy, dz):
    # The grid has empty margins, so wrapping around never brings anything in.
    return np.roll(solid, (dx, dy, dz), (0, 1, 2))


def rods(radius):
    """A ball as rods along z: { half length: the places (dx, dy) of all rods of that length }."""
    n = int(np.ceil(radius))
    found = {}
    for i in range(-n, n + 1):
        for j in range(-n, n + 1):
            left = radius * radius - i * i - j * j
            if left >= 0:
                found.setdefault(int(np.sqrt(left)), []).append((i, j))
    return found


def grow(solid, radius):
    out = np.zeros_like(solid)
    long_, done = solid.copy(), 0
    for half, places in sorted(rods(radius).items()):
        while done < half:
            done += 1
            long_ |= shift(solid, 0, 0, done) | shift(solid, 0, 0, -done)
        for i, j in places:
            out |= shift(long_, i, j, 0)
    return out


def soften(solid, radius):
    """The share of the ball around every place that is filled."""
    out = np.zeros(solid.shape, np.int32)
    long_, done, count = solid.astype(np.int32), 0, 0
    for half, places in sorted(rods(radius).items()):
        while done < half:
            done += 1
            long_ += shift(solid, 0, 0, done).astype(np.int32) + shift(solid, 0, 0, -done)
        for i, j in places:
            out += shift(long_, i, j, 0)
        count += len(places) * (2 * half + 1)
    return out.astype(np.float32) / count


# --- The warden's head and body: not written out, the clothes are cut to fit them ---
# PROFILE of figure.js: height, half width, back, front. The crown itself has no width, so it is left out.
listed = re.search(r"PROFILE = \[(.*?)\];", (WARDEN / "figure.js").read_text(encoding="utf-8"), re.S).group(1)
levels, halves, backs, fronts = np.array(json.loads(f"[{listed.strip().rstrip(',')}]"))[:0:-1].T
back, front_ = np.interp(y, levels, backs), np.interp(y, levels, fronts)
figure = (x / np.interp(y, levels, halves)) ** 2 + ((2 * z - back - front_) / (front_ - back)) ** 2 <= 1
figure &= (y <= 23) & (y >= LOWEST)
head = figure & (y >= -19)
cranium = blob(0, 6, -1, 14.4, 15, 16, 2.5)  # hats are grown from this squarer shape
hat_line = y > 9 + 0.2 * z

neck = ((x / 8.4) ** 2 + ((z + 2) / 8.6) ** 2 <= 1) & (y <= -12) & (y >= -34)
ring = (np.abs(x / 33) ** 2.5 + np.abs((z + 2) / 13) ** 2.5) ** (1 / 2.5)
top = -29 - 5 * (ax / 33) ** 1.5 - 9 * (1 - np.sqrt(np.clip(1 - ring ** 4, 0, 1)))
torso = (ring <= 1) & (y <= top)
torso |= rod((0, -30, -2), (22, -35, -2), 8.5, 4, mirror=True)  # slope from the neck
torso |= grow(figure, 1) & (y <= -25)  # nothing of him shows through a suit
torso &= y >= LOWEST
front = z > 2


# --- Putting things together ----------------------------------------------
def painted(tone, *patches):
    """Tones for the whole grid: one tone, then patches (where, tone) over it."""
    out = np.full(x.shape, T[tone])
    for where, name in patches:
        out[where] = T[name]
    return out


def joined(*pieces):
    """Several (solid, tones) as one; the later ones lie on top."""
    solid, tone = np.zeros(x.shape, bool), np.zeros(x.shape, int)
    for own, own_tone in pieces:
        solid = solid | own
        tone = np.where(own, own_tone, tone)
    return solid, tone


def bent(piece, find):
    """The piece in another shape: find(x, y, z) tells for every place of the grid where to look in the old one."""
    solid, tone = piece
    spots = [np.round(at - low).astype(int) for at, low in zip(find(x, y, z), (x.min(), y.min(), z.min()))]
    inside = np.ones(x.shape, bool)
    for spot, size in zip(spots, x.shape):
        inside &= (spot >= 0) & (spot < size)
    spots = tuple(np.where(inside, spot, 0) for spot in spots)
    return solid[spots] & inside, tone[spots]


def moved(piece, centre, size=1.0, roll=0.0, nod=0.0, turn=0.0):
    """The piece around the middle of the grid: smaller, leaning to the side (roll), forward (nod), turned (turn). Degrees."""
    r, n, t = np.radians([roll, nod, turn])
    lean = np.array([[np.cos(r), -np.sin(r), 0], [np.sin(r), np.cos(r), 0], [0, 0, 1]])
    bow_ = np.array([[1, 0, 0], [0, np.cos(n), -np.sin(n)], [0, np.sin(n), np.cos(n)]])
    spin = np.array([[np.cos(t), 0, np.sin(t)], [0, 1, 0], [-np.sin(t), 0, np.cos(t)]])
    back_ = (lean @ bow_ @ spin).T / size
    return bent(piece, lambda px, py, pz: [
        back_[i, 0] * px + back_[i, 1] * py + back_[i, 2] * pz + centre[i] for i in range(3)
    ])


def flower(cx, cy, cz, size, turn=0.0, petals="shirt", heart="gold"):
    """A flower that looks to the viewer, or to the side by `turn` (radians)."""
    leaves = np.zeros(x.shape, bool)
    for k in range(5):
        a = k * 2 * np.pi / 5 + 0.3
        along, up = size * 0.62 * np.cos(a), size * 0.62 * np.sin(a)
        leaves |= blob(cx + along * np.cos(turn), cy + up, cz - along * np.sin(turn), size * 0.5, size * 0.5, size * 0.5)
    middle = blob(cx + size * 0.35 * np.sin(turn), cy, cz + size * 0.35 * np.cos(turn), size * 0.4, size * 0.4, size * 0.4)
    return leaves | middle, painted(petals, (middle, heart))


def front_at(solid, px, py):
    """How far to the viewer a solid reaches at a place."""
    column = solid[int(round(px)) + 42, int(round(py)) + 70]
    return float(z[0, 0][column].max()) if column.any() else 0.0


def pile(wide_, tall_, deep_, folds=2):
    """Cloth folded to a flat packet, with the edges of its layers to be seen."""
    packet = blob(0, 0, 0, wide_, tall_, deep_, 6)
    edge = ~blob(0, 0, 0, wide_ - 1, tall_ - 1, 99, 6)
    for k in range(folds):
        packet &= ~(edge & (np.abs(z - deep_ * (2 * (k + 1) / (folds + 1) - 1)) < 0.6))
    return packet


def coil(outer, turns, deep_, tail=0):
    """A band rolled up, seen from its edge. The second result is 0 to 1 across every layer."""
    r = np.sqrt(x ** 2 + y ** 2)
    layer = (r / outer * turns - np.arctan2(y, x) / (2 * np.pi)) % 1
    roll_ = (r <= outer) & (np.abs(z) <= deep_)
    if tail:
        roll_ |= (y <= -outer + outer / turns) & (y >= -outer) & (x >= 0) & (x <= outer + tail) & (np.abs(z) <= deep_)
    return roll_ & ~((layer < 0.22) & (z > deep_ - 1) & (r > 2)), layer
