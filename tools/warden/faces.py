"""What he wears on his eyes, on his nose and in his ears."""
from base import *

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


# Ski goggles.
goggle = blob(0, 1.5, 16.5, 14.6, 7.6, 4, 3) & ~blob(0, -8, 17, 4, 4.4, 9)
goggle_glass = goggle & blob(0, 1.5, 16.5, 12.6, 5.7, 9, 3) & ~blob(0, -8, 17, 5.4, 5.8, 9)
goggle_band = grow(cranium, 2.4) & ~cranium & (np.abs(y - 1.5) <= 2.4) & (z <= 14)
goggles = (goggle & ~(goggle_glass & (z >= 20))) | goggle_band
goggles_tone = painted("shirt", (goggle_band, "scarf"), (goggle_band & (np.abs(y - 1.5) <= 0.6), "scarfStripe"), (goggle_glass, "lens"),
                       (goggle_glass & (np.abs(x + y * 0.7 + 6) <= 1), "light"))

# A monocle on a chain.
one = np.sqrt((x - 7) ** 2 + (y - 1) ** 2)
monocle_glass = (one > 4.6) & (one < 6.4) & (z >= 17) & (z <= 18)
glint = (one <= 4.6) & (z == 17) & (np.abs(x - y - 5) <= 0.8)
monocle = monocle_glass | glint
for k in range(12):
    a = k / 11
    monocle |= blob(12.6 + 2.2 * np.sin(a * 3.1), -1 - 21 * a, 16 - 5 * a, 1, 1, 1)
monocle_tone = painted("gold", (glint, "light"))

# An eye patch.
patch_ = (np.abs((x + 7) / 6.4) ** 2.6 + np.abs((y - 0.5) / 6) ** 2.6 <= 1) & (z >= 16) & (z <= 18)
patch_core = patch_ & (np.abs((x + 7) / 4.9) ** 2.6 + np.abs((y - 0.5) / 4.6) ** 2.6 <= 1)
# His head is wider than the shape hats are grown from in some places, and there the strap would have holes.
skull = cranium | head
patch_band = grow(skull, 1.8) & ~skull & (np.abs(y - 4.4 - 0.32 * x) <= 1.2)
patch = patch_ | patch_band
patch_tone = painted("frame", (patch_core, "tux"), (patch_core & (z >= 18) & (np.abs(x + 7) + np.abs(y - 0.5) <= 2), "badge"))


def heart(across, up, size):
    u, v = across / size, (up + size * 0.1) / size
    return (u ** 2 + v ** 2 - 1) ** 3 - u ** 2 * v ** 3 <= 0


hearts_rim = heart(ax - 7.4, y - 1, 6.2) & (z >= 17) & (z <= 18)
hearts_glass = hearts_rim & heart(ax - 7.4, y - 1, 4.4)
hearts = hearts_rim | bridge | arms
hearts_tone = painted("shirt", (hearts_glass, "badge"), (hearts_glass & (np.abs(ax - 5.6) + np.abs(y - 3) <= 1.4), "light"))

# A moustache.
moustache = rod((1.4, -5.4, 17.5), (6.5, -7, 17), 2.4, 2.3, mirror=True) | rod((6.5, -7, 17), (11.5, -5, 15), 2.3, 1.3, mirror=True)
moustache |= rod((11.5, -5, 15), (12.6, -2, 14.5), 1.3, 0.7, mirror=True)
moustache_tone = painted("shirt", ((ax <= 0.6) | (np.round(ax + y * 1.6) % 5 == 0), "metal"))

# A clown's nose, a snowman's carrot, a plaster.
clown = blob(0, -3.6, 19.4, 4, 4, 4)
clown_tone = painted("badge", (blob(-1.5, -1.9, 22.3, 1.3, 1.3, 1.6), "light"))
carrot = rod((0, -3.4, 16), (0.8, -4.8, 31), 2.9, 0.8)
carrot_tone = painted("badge", ((np.round(z) % 4 == 0) & (np.sin(z * 2.3) * 3 > x), "hatBand"))
# The plaster is a straight strip with round ends and a raised pad in its middle; it bends only a little round his nose.
plaster_front = front_at(head, 0, -3) + 2 - 0.018 * x ** 2
plaster_strip = (np.abs(y + 3) <= 3) & (ax <= 10) & (ax + np.abs(y + 3) <= 11.5) & (z <= plaster_front) & (z > plaster_front - 2)
plaster_pad = (np.abs(y + 3) <= 2) & (ax <= 3) & (z <= plaster_front + 1) & (z > plaster_front - 2)
plaster_dots = plaster_strip & ((ax == 5) | (ax == 7)) & ((y == -2) | (y == -4)) & (z > plaster_front - 1)
plaster = plaster_strip | plaster_pad
plaster_tone = painted("badge", (plaster_dots, "hatBand"), (plaster_pad, "shirt"))

# More earrings: cubes, drops, moons.
hook = (np.abs(ax - 15.5) <= 0.6) & (y >= -6) & (y <= -1) & (np.abs(z) <= 0.6)
cubes = (np.abs(ax - 16) <= 2.6) & (np.abs(y + 8.5) <= 2.6) & (np.abs(z) <= 2.6)
cube_edge = cubes & ((np.abs(ax - 16) > 1.6).astype(int) + (np.abs(y + 8.5) > 1.6) + (np.abs(z) > 1.6) >= 2)
cubes |= hook
cubes_tone = painted("badge", (cube_edge | hook, "light"))
drops = rod((15.6, -5, 0), (15.6, -11, 0), 0.7, 2.7, mirror=True) | hook
drops_tone = painted("badge", (hook, "metal"), ((np.abs(ax - 14.8) <= 0.6) & (np.abs(y + 10) <= 1.2) & (z > 0), "light"))
moons = (np.sqrt((ax - 17) ** 2 + (y + 8) ** 2) <= 5.2) & (np.sqrt((ax - 19.2) ** 2 + (y + 6.6) ** 2) > 4.4) & (np.abs(z) <= 1)
moons |= hook
moons_tone = painted("gold", (hook, "metal"))


# Braces of the code: { on one side, } on the other, their points away from him.
def brace(up, across, tall, line=1.1):
    """A curly brace: up from its middle, across to its point."""
    high = np.abs(up)
    stem = (np.abs(across) <= line) & (high >= line) & (high <= tall - line)
    point = (across >= -line) & (across <= 3.6) & (high <= line)
    ends = (across >= -3.8) & (across <= line - 0.6) & (np.abs(high - tall + line) <= line)
    return stem | point | ends


brackets = brace(y + 11.5, ax - 17.5, 6.6) & (np.abs(z) <= 1.2)
brackets_hook = (np.abs(ax - 15.5) <= 0.6) & (y >= -6) & (y <= -1) & (np.abs(z) <= 0.6)
brackets |= brackets_hook
brackets_tone = painted("badge", (z >= 1, "light"), (brackets_hook, "metal"))

# A flower behind one ear only.
def blossom(cx, cy, cz, size=1.0):
    """A flower that looks at the viewer: petals, its middle and two leaves."""
    u, v = (x - cx) / size, (y - cy) / size
    r, angle = np.hypot(u, v), np.arctan2(u, v)
    cup = np.abs(z - cz - r * 0.22) <= 1  # the petals bend forward
    petals = (r <= 4.2 + 1.9 * np.cos(5 * angle)) & cup
    heart_ = (r <= 1.9) & (np.abs(z - cz - 1) <= 1.4)
    leaves = blob(cx + 3.6 * size, cy - 4.6 * size, cz - 1.4, 4 * size, 1.7 * size, 1) | blob(cx - 1.6 * size, cy - 5.4 * size, cz - 1.4, 1.7 * size, 3.6 * size, 1)
    return petals | heart_ | leaves, painted("shirt", (leaves, "badge"), ((r > 3.2) & petals, "light"), (heart_, "gold"))


flower, flower_tone = blossom(15.5, 4.5, 7)

# --- How they lie when nobody wears them ----------------------------------
def folded(solid, tone, stems="frame", low=-3):
    """Glasses with their arms folded behind them."""
    face = moved((solid & (z >= 14), tone), (0, 1, 17))
    first = (np.abs(y - 2 - x * 0.05) <= 0.6) & (x >= -13) & (x <= 9) & (np.abs(z - low) <= 0.6)
    second = (np.abs(y - 1 + x * 0.05) <= 0.6) & (x >= -9) & (x <= 13) & (np.abs(z - low + 2) <= 0.6)
    ends = (ax >= 13) & (ax <= 14) & (np.abs(y - 1) <= 0.6) & (z >= low - 2) & (z <= 1)
    return joined((first | second | ends, painted(stems)), face)


def on_card(solid, tone, size=1.0):
    """A pair of earrings on the card they are sold on."""
    pair = [moved((solid & (x * side > 0), tone), (side * 15.6, -5.5, 0), size) for side in (1, -1)]
    pair = [tuple(np.roll(part, (side * 5, 1, 2), (0, 1, 2)) for part in own) for side, own in zip((1, -1), pair)]
    return joined((card, card_tone), *pair)


card = blob(0, 0, -1, 12, 9.5, 1, 8)
card_tone = painted("hat", (~blob(0, 0, -1, 11, 8.5, 9, 8), "satin"), ((np.abs(y + 6.5) <= 0.5) & (ax <= 5) & (z >= 0), "badge"))
card &= np.sqrt(x ** 2 + (y - 7) ** 2) > 1.4  # the hole it hangs by
goggles_loop = (np.abs(np.sqrt((x / 12.5) ** 2 + ((y + 2) / 11) ** 2) - 1) <= 0.1) & (y < 0) & (np.abs(z + 3) <= 2.4)
heap = np.zeros(x.shape, bool)
for k in range(26):  # the chain of the monocle, lying in loops
    a = k * 0.75
    heap |= blob((4 + k * 0.22) * np.cos(a), -7 + 2.6 * np.sin(a), -2 + k % 3, 1, 1, 1)
monocle_there = [np.roll(part, 3, 1) for part in moved((monocle_glass | glint, monocle_tone), (7, 1, 17), 1.25)]
patch_loop = (np.abs(np.sqrt((x / 11) ** 2 + (y / 8) ** 2) - 1) <= 0.09) & (np.abs(z + 1) <= 0.9)

GLASSES = {
    "round": {"worn": (round_glasses, round_tone), "packed": folded(round_glasses, round_tone)},
    "visor": {"worn": (visor, visor_tone), "packed": folded(visor, visor_tone)},
    "pixel": {"worn": (pixel, pixel_tone), "packed": folded(pixel, pixel_tone, "badge")},
    "goggles": {"worn": (goggles, goggles_tone), "packed": joined(
        (goggles_loop, painted("scarf", (np.abs(z + 3) <= 0.6, "scarfStripe"))),
        moved((goggles & (z >= 14), goggles_tone), (0, -1.5, 16.5), 0.95, nod=-8))},
    "monocle": {"worn": (monocle, monocle_tone), "packed": joined((heap, painted("gold")), monocle_there)},
    "patch": {"worn": (patch, patch_tone), "packed": joined(
        (patch_loop, painted("frame")), moved((patch_, patch_tone), (-7, 0.5, 17), 1.2, roll=-12))},
    "hearts": {"worn": (hearts, hearts_tone), "packed": folded(hearts, hearts_tone, "shirt")},
}
NOSES = {
    "moustache": {"worn": (moustache, moustache_tone), "packed": moved((moustache, moustache_tone), (0, -5, 16.5), 1.1, roll=14)},
    "clown": {"worn": (clown, clown_tone), "packed": moved((clown, clown_tone), (0, -3.6, 19.4), 1.8)},
    "carrot": {"worn": (carrot, carrot_tone), "packed": moved((carrot, carrot_tone), (0.4, -4, 23), 1.5, roll=-24, turn=78)},
    "plaster": {"worn": (plaster, plaster_tone), "packed": moved((plaster, plaster_tone), (0, -3, 17), 1.4)},
}
EARRINGS = {
    "studs": {"worn": (studs, metal_tone), "packed": on_card(np.roll(studs, -3, 1), metal_tone)},
    "hoops": {"worn": (hoops, metal_tone), "packed": on_card(hoops, metal_tone, 0.9)},
    "stars": {"worn": (stars, gold_tone), "packed": on_card(stars, gold_tone, 0.85)},
    "cubes": {"worn": (cubes, cubes_tone), "packed": on_card(cubes, cubes_tone)},
    "drops": {"worn": (drops, drops_tone), "packed": on_card(drops, drops_tone)},
    "brackets": {"worn": (brackets, brackets_tone), "packed": on_card(np.roll(brackets, 3, 1), brackets_tone, 0.8)},
    "moons": {"worn": (moons, moons_tone), "packed": on_card(moons, moons_tone, 0.85)},
    "flower": {"worn": (flower, flower_tone), "packed": blossom(0, 1, 0, 1.6)},
}
