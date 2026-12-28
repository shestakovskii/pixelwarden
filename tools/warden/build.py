"""Builds the clothes of the PixelWarden (original artwork, made only of simple shapes).

python tools/warden/build.py   (needs numpy)

The warden himself is not here: web/ui/warden/figure.js makes him from a list of numbers.

Every part is a solid on one grid (x right, y up, z to the viewer), then only its
visible cubes are written to web/ui/warden/model.json. Five bytes per cube:
x+64, y+64, z+64, tone + 32 * openness (0 to 7, 7 = nothing around it), and the
direction the surface faces: an octahedral map with 4 bits per axis.
"""
import base64
import json
import re
from pathlib import Path

import numpy as np

WARDEN = Path(__file__).resolve().parents[2] / "web" / "ui" / "warden"
OUT = WARDEN / "model.json"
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
    return (
        np.abs((px - cx) / rx) ** power
        + np.abs((y - cy) / ry) ** power
        + np.abs((z - cz) / rz) ** power
    ) <= 1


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


def ball(radius):
    n = int(np.ceil(radius))
    span = range(-n, n + 1)
    return [(i, j, k) for i in span for j in span for k in span
            if i * i + j * j + k * k <= radius * radius]


def grow(solid, radius):
    out = np.zeros_like(solid)
    for step in ball(radius):
        out |= shift(solid, *step)
    return out


def soften(solid, radius):
    steps = ball(radius)
    return sum(shift(solid, *step).astype(np.float32) for step in steps) / len(steps)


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

# --- Hats ----------------------------------------------------------------
skull = grow(cranium, 3) | grow(head, 2)  # no top of the head shows through a hat
cap = skull & hat_line
brim_y = np.round(12.4 - (x / 13) ** 2 * 2.6 - np.clip(z - 18, 0, 20) * 0.12)
brim = ((x / 14) ** 2 + ((z - 13) / 15) ** 2 <= 1) & (z > 9) & ((y == brim_y) | (y == brim_y + 1))
cap_badge = grow(cap, 1) & (np.abs(x) + np.abs(y - 17) <= 3) & (z > 8)
button = blob(0, 24.5, -1, 2.4, 1.4, 2.4)
cap |= brim | cap_badge | button
cap_tone = np.full(x.shape, T["hat"])
cap_tone[brim | button] = T["hatBand"]
cap_tone[cap_badge] = T["badge"]

crown = ((x / (15.4 + np.clip(y - 26, 0, 20) * 0.14)) ** 2 + ((z + 1) / 17) ** 2 <= 1) & hat_line & (y <= 38)
crown |= grow(cranium, 1.8) & hat_line & (y < 20)
wide = (x / 23) ** 2 + ((z + 1) / 23) ** 2
top_brim_y = np.round(10 + 0.18 * z + np.clip(ax - 17, 0, 9) * 0.45)
top_brim = (wide <= 1) & ((y == top_brim_y) | (y == top_brim_y + 1))
tophat = crown | top_brim
tophat_tone = np.full(x.shape, T["hat"])
tophat_tone[crown & ~top_brim & (y <= 17 + 0.18 * z)] = T["hatBand"]

knit = skull & hat_line
angle = np.arctan2(x, z + 1)
fold = grow(cranium, np.sqrt(17)) & hat_line & (y <= 15.5 + 0.2 * z)
rib = np.floor(angle * 9) % 2 == 0
fold &= ~(rib & ~grow(cranium, 3))
pompom = blob(0, 27, -2, 5, 5, 5) & ~((noise > 0.72) & ~blob(0, 27, -2, 4, 4, 4))
beanie = knit | fold | pompom
beanie_tone = np.where((y // 3) % 2 == 0, T["scarf"], T["scarfStripe"])
beanie_tone[y <= 15.5 + 0.2 * z] = T["scarf"]
beanie_tone[pompom] = T["shirt"]

# A crown: a band with spikes, open at the top, and a ball on every spike.
SPIKES = 9
wave = np.abs(((angle / (2 * np.pi) * SPIKES) % 1) * 2 - 1)  # 1 at a spike, 0 between two
wide_ring = np.sqrt((x / 16.6) ** 2 + ((z + 1) / 17.8) ** 2)
tall = 17 + 9 * wave ** 1.3
royal = (wide_ring > 0.93 + (y - 12) * 0.002) & (wide_ring < 1.05 + (y - 12) * 0.004) & (y >= 10 + 0.2 * z) & (y <= tall + 0.1 * z)
band = grow(cranium, 3.4) & ~grow(cranium, 1) & hat_line & (y <= 14 + 0.2 * z)
gems = np.zeros_like(royal)
for spike in range(SPIKES):
    turn_ = (spike + 0.5) / SPIKES * 2 * np.pi
    sx, sz = 16.8 * np.sin(turn_), 18 * np.cos(turn_) - 1
    gems |= blob(sx, 26.5 + 0.1 * sz, sz, 1.7, 1.7, 1.7)
stones = grow(cranium, 4.2) & hat_line & (np.abs(y - 12 - 0.2 * z) <= 1.3) & (wave < 0.3)
royal |= band | gems | stones
royal_tone = np.full(x.shape, T["gold"])
royal_tone[gems] = T["light"]
royal_tone[stones] = T["badge"]

# A wizard's hat: a cone whose tip bends to the side, with stars on it.
rise = np.clip((y - 9) / 37, 0, 1)
bend = 9 * rise ** 2.2
radius = 17.6 * (1 - rise) ** 0.85 + 0.6
folds = 0.8 * np.sin(y * 0.9 + x * 0.12)
cone = ((x - bend) ** 2 + ((z + 1) * 0.94) ** 2 <= np.clip(radius + folds, 0, 99) ** 2) & hat_line & (y <= 46)
cone |= grow(cranium, 1.8) & hat_line & (y < 18)
wizard = cone | ((wide <= 1.18) & ((y == top_brim_y) | (y == top_brim_y + 1)))
wizard_tone = np.full(x.shape, T["scarf"])
wizard_tone[cone & (y <= 15 + 0.18 * z)] = T["gold"]
for star_x, star_y, size in ((-7, 23, 3.4), (5, 28, 2.6), (1, 35, 2.2), (9, 20, 2.2), (-1, 19, 1.6)):
    away = np.abs(x - star_x) ** 0.7 + np.abs(y - star_y) ** 0.7
    wizard_tone[cone & (z > 0) & (away <= size ** 0.7)] = T["gold"]

# Headphones: a band over the head and two cups.
over = np.sqrt((x / 17.4) ** 2 + ((y - 4) / 22) ** 2)
phones_band = (over > 0.95) & (over < 1.07) & (y >= 3) & (np.abs(z + 1) <= 2.4)
cups = blob(17, 0.5, -1, 3.6, 7.2, 6.6, 2.6, mirror=True)
glow = blob(20.4, 0.5, -1, 1.2, 3.6, 3.4, mirror=True)
rim_ = cups & (ax < 15.6)
phones = phones_band | cups | glow
phones_tone = np.full(x.shape, T["hat"])
phones_tone[phones_band & (y > 20)] = T["satin"]
phones_tone[rim_] = T["tux"]
phones_tone[glow] = T["badge"]

# --- Glasses ------------------------------------------------------------
gap = np.sqrt((ax - 7) ** 2 + (y - 1) ** 2)
rims = (gap > 4.6) & (gap < 6.1) & (z == 18)
bridge = (ax <= 2) & (y == 3) & (z >= 18) & (z <= 19)
arms = grow(head, 1.5) & ~head & (ax >= 11) & (y == 2) & (z > -1) & (z < 19)
arms &= z < 15
arms |= (ax >= 13) & (ax <= 14) & (y == 2) & (z >= 14) & (z <= 17)
round_glasses = rims | bridge | arms
round_tone = np.full(x.shape, T["frame"])

visor_shell = grow(cranium, 3) & ~grow(cranium, 1) & (z > 3) & (y >= -3) & (y <= 6)
visor_shell |= (np.abs(z - 18) <= 1) & (ax <= 11) & (y >= -3) & (y <= 6)
visor_shell &= ~((ax <= 2) & (y < -1))
visor = visor_shell | (grow(cranium, 1.8) & (np.abs(y - 1.5) <= 1) & (z <= 3) & (z > -3))
visor_tone = np.where((y == 6) | (y == -3) | (z <= 4), T["frame"], T["lens"])

# Sunglasses made of big pixels, two cubes each.
px_, py_ = np.floor(ax / 2), np.floor((y + 4) / 2)
lens = (px_ >= 1) & (px_ <= 6) & (py_ <= 3) & (py_ >= np.where(px_ == 1, 2, np.where(px_ == 6, 1, 0)))
bar = (py_ == 3) & (px_ <= 7)
pixel = (lens | bar) & (z >= 17) & (z <= 18)
side = np.floor(x / 2)
shine = lens & (((side == 2) & (py_ == 2)) | ((side == 3) & (py_ == 1)) | ((side == -5) & (py_ == 2)) | ((side == -4) & (py_ == 1)))
pixel_arms = grow(head, 1.5) & ~head & (ax >= 11) & (y >= 2) & (y <= 3) & (z > -1) & (z < 15)
pixel_arms |= (ax >= 13) & (ax <= 15) & (y >= 2) & (y <= 3) & (z >= 14) & (z <= 17)
pixel |= pixel_arms
pixel_tone = np.full(x.shape, T["lens"])
pixel_tone[bar | pixel_arms] = T["badge"]
pixel_tone[shine] = T["shirt"]

# --- Earrings -----------------------------------------------------------
# They hang where ears would be. A hoop is seen almost from its edge, like on a real ear.
studs = (ax >= 13) & (ax <= 15) & (y >= -3) & (y <= -1) & (z >= -1) & (z <= 1)
EDGE = np.radians(24)
hoop_side = (ax - 14.2) * np.cos(EDGE) - z * np.sin(EDGE)
hoop_along = (ax - 14.2) * np.sin(EDGE) + z * np.cos(EDGE)
hoop_r = np.sqrt(hoop_along ** 2 + (y + 7) ** 2)
hoops = (hoop_r > 3.9) & (hoop_r < 5.4) & (np.abs(hoop_side) <= 0.7)
metal_tone = np.full(x.shape, T["metal"])

stars = (np.abs(ax - 16.5) ** 0.62 + np.abs(y + 8) ** 0.62 <= 5.6 ** 0.62) & (np.abs(z - 1) <= 1)
stars |= (np.abs(ax - 15.5) <= 0.6) & (y >= -4) & (y <= -1) & (np.abs(z - 1) <= 0.5)
gold_tone = np.full(x.shape, T["gold"])

# --- Scarf --------------------------------------------------------------
tube = np.sqrt((x / 1.05) ** 2 + (z + 2) ** 2) - 11.5
scarf = tube ** 2 + ((y + 26.5) * 0.95) ** 2 <= 3.6 ** 2
scarf |= np.sqrt((x / 1.05) ** 2 + (z + 2) ** 2) + np.abs(y + 30) * 0.4 <= 14.5
scarf &= (y >= -31) & (y <= -22)
tail = grow(torso, 3) & front & (x >= -11) & (x <= -4) & (y <= -28) & (y >= -48)
tail &= ~((y == -48) & (x % 2 == 0))
knot = blob(-7, -28, 11, 5, 4.4, 4)
scarf |= tail | knot
turns = np.where(tail & ~knot, y, np.round(angle * 9 + y * 0.5))
scarf_tone = np.where(turns % 6 < 2, T["scarfStripe"], T["scarf"])

# A medal on a ribbon.
lying = grow(torso, 3) & ~grow(torso, 1) & front
ribbon = lying & (np.abs(ax - (y + 42) * 0.62) <= 2.2) & (y <= -28) & (y >= -42)
ribbon |= grow(neck, 1.6) & ~neck & (y >= -29) & (y <= -26)
round_ = np.sqrt(x ** 2 + (y + 44.5) ** 2)
disc = grow(torso, 4.4) & ~grow(torso, 1) & front & (round_ <= 5.6)
medal = ribbon | disc
medal_tone = np.where(np.abs(ax - (y + 42) * 0.62) <= 0.8, T["scarfStripe"], T["scarf"])
medal_tone[disc] = T["gold"]
medal_tone[disc & (np.abs(x) ** 0.7 + np.abs(y + 44.5) ** 0.7 <= 3.2 ** 0.7)] = T["badge"]

# --- Suits ---------------------------------------------------------------
tuxedo = torso.copy()
tuxedo_tone = np.full(x.shape, T["tux"])
opening = 9.5 - (-30 - y) * 0.36
tuxedo_tone[front & (ax <= opening)] = T["shirt"]
tuxedo_tone[front & (x == 0) & (y % 5 == 0)] = T["tux"]
lapel = grow(torso, 1.4) & front & (ax > opening) & (ax <= opening + 5 + (y > -38) * 1.5) & (y <= -31)
wing = grow(neck, 1.8) & ~neck & (y >= -31) & (y <= -25) & ((ax > 2 + (y + 31) * 0.7) | ~front)
bow = front & (z <= 15) & (z >= 9) & (np.abs(y + 31) <= 0.8 + np.clip(ax - 1, 0, 9) * 0.45) & (ax <= 8)
bow |= blob(0, -31, 13, 2, 2.2, 3)
pocket = grow(torso, 1.4) & front & (np.abs(x - 19) <= 2) & (y <= -39 - (x % 2)) & (y >= -42)
tuxedo |= lapel | wing | bow | pocket
tuxedo_tone[lapel] = T["satin"]
tuxedo_tone[wing] = T["shirt"]
tuxedo_tone[bow] = T["satin"]
tuxedo_tone[pocket] = T["badge"]

space = grow(torso, 2)
space_tone = np.full(x.shape, T["space"])
orbit = np.sqrt(x ** 2 + (z + 1) ** 2) - 14.5
locking = orbit ** 2 + (y + 27.5) ** 2 <= 3.1 ** 2
space_tone[(ax >= 26) & (ax <= 28)] = T["spaceTrim"]
panel = grow(torso, 3.4) & front & (ax <= 9) & (y <= -37) & (y >= -49)
space |= panel | rod((9, -46, 14), (20, -52, 9), 1.8, 1.8)
ring_tone = np.where(np.round(angle * 6) % 6 == 0, T["light"], T["spaceTrim"])
space_tone[panel] = T["spaceTrim"]
space_tone[panel & (ax <= 7) & (y <= -39) & (y >= -47)] = T["tux"]
space_tone[panel & (y == -41) & (x % 3 == 0) & (ax <= 6)] = T["light"]
space_tone[panel & (y <= -44) & (y >= -45) & (x >= -6) & (x <= 1)] = T["badge"]
space_tone[panel & (y <= -44) & (y >= -45) & (x >= 4) & (x <= 6)] = T["light"]

# --- Write the surface cubes --------------------------------------------
person = head | neck | torso


def pack(solid, tone, around=person, inside=head, thin=False):
    filled = solid | inside
    buried = np.ones_like(solid)
    for step in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)):
        buried &= shift(filled, *step)
    openness = np.clip((1 - soften(solid | around, 3)) / 0.62, 0, 1)
    slope = -np.stack(np.gradient(soften(solid if thin else filled, 2)))
    slope /= np.maximum(np.linalg.norm(slope, axis=0), 1e-6)
    keep = solid & ~buried & (y > LOWEST + 1)
    if not thin:
        keep &= slope[2] > -0.7  # the back is never turned to the viewer
    n = slope[:, keep]
    n = n / np.maximum(np.abs(n).sum(axis=0), 1e-6)
    u, v = n[0], n[1]
    fold_u = (1 - np.abs(v)) * np.where(u < 0, -1, 1)
    fold_v = (1 - np.abs(u)) * np.where(v < 0, -1, 1)
    u, v = np.where(n[2] < 0, fold_u, u), np.where(n[2] < 0, fold_v, v)
    facing = np.round((u + 1) * 7.5) * 16 + np.round((v + 1) * 7.5)
    rows = np.stack(
        [x[keep] + 64, y[keep] + 64, z[keep] + 64,
         tone[keep] + 32 * np.round(openness[keep] * 7), facing],
        axis=1,
    ).astype(np.uint8)
    return {"count": len(rows), "data": base64.b64encode(rows.tobytes()).decode()}


def without(solid):
    """Clothes never cut into the head."""
    return solid & ~head


def lined(hat):
    """A dark floor inside a hat. On his head it is hidden; in the hand nobody looks into an empty shell."""
    floor = head & ~grow(~head, 1) & hat_line & (y <= 10.2 + 0.2 * z)
    down = 7 * 16 + 0  # the octahedral map of (0, -1, 0)
    count = int(floor.sum())
    rows = np.stack([x[floor] + 64, y[floor] + 64, z[floor] + 64,
                     np.full(count, T["tux"] + 32), np.full(count, down)], axis=1).astype(np.uint8)
    data = base64.b64decode(hat["data"]) + rows.tobytes()
    return {"count": hat["count"] + count, "data": base64.b64encode(data).decode()}


parts = {
    "hat.cap": lined(pack(without(cap), cap_tone)),
    "hat.tophat": lined(pack(without(tophat), tophat_tone)),
    "hat.beanie": lined(pack(without(beanie), beanie_tone)),
    "hat.headphones": pack(without(phones), phones_tone),
    "hat.crown": pack(without(royal), royal_tone, inside=np.zeros_like(head)),
    "hat.wizard": lined(pack(without(wizard), wizard_tone)),
    "glasses.round": pack(without(round_glasses), round_tone, thin=True),
    "glasses.visor": pack(without(visor), visor_tone, thin=True),
    "glasses.pixel": pack(without(pixel), pixel_tone, thin=True),
    "earrings.stars": pack(without(stars), gold_tone, thin=True),
    "earrings.studs": pack(without(studs), metal_tone, thin=True),
    "earrings.hoops": pack(without(hoops), metal_tone, thin=True),
    "scarf.knit": pack(without(scarf), scarf_tone, inside=neck | torso),
    "scarf.medal": pack(without(medal), medal_tone, inside=neck | torso),
    "suit.tuxedo": pack(tuxedo & ~neck, tuxedo_tone, inside=neck),
    "suit.space": pack(space & ~neck, space_tone, inside=neck),
    "spaceRing": pack(locking & ~neck, ring_tone, inside=neck | space),
}
text = json.dumps({"tones": TONES, "parts": parts}, separators=(",", ":"))
OUT.write_text(text + "\n", encoding="utf-8", newline="\n")
for name, part in parts.items():
    print(f"{name:16}{part['count']}")
print("cubes", sum(part["count"] for part in parts.values()), "bytes", len(text))
