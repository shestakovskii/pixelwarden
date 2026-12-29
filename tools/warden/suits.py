"""Suits. The picture of him ends above their lower edge, so they have none."""
from base import *

angle = np.arctan2(x, z + 1)

arm = ax - 21.5 - (y + 50) * 0.06  # above 0: the sleeve
sleeve = (arm > 0) & (y < -36)
seam = (np.abs(arm) <= 0.8) & (y < -37)


def lifted(solid, low, high=0):
    """What lies on a solid, from `low` cubes over it to `high`."""
    return grow(solid, high) & ~(grow(solid, low) if low else solid)


# --- Tuxedo: a jacket with sleeves of its own, a flower, two buttons ---
jacket = torso & ~(seam & ~grow(~torso, 1.5) & front) | (grow(torso, 1) & sleeve & (arm > 1))
opening = 9.5 - (-30 - y) * 0.42
lapel = grow(torso, 1.6) & front & (ax > opening) & (ax <= opening + 5 + (y > -39) * 2.5 - (y > -36) * 1.5) & (y <= -31)
wing = grow(neck, 1.8) & ~neck & (y >= -31) & (y <= -25) & ((ax > 2 + (y + 31) * 0.7) | ~front)
bow = front & (z <= 15) & (z >= 9) & (np.abs(y + 31) <= 0.8 + np.clip(ax - 1, 0, 9) * 0.45) & (ax <= 8)
bow |= blob(0, -31, 13, 2, 2.2, 3)
rose = flower(17, -39, front_at(torso, 17, -39) + 1.5, 3.4, 0, "badge", "light")
tuxedo = joined(
    (jacket, painted("tux", (seam, "satin"), (front & (ax <= opening), "shirt"), (front & (x == 0) & (y % 5 == 0), "tux"))),
    (lapel, painted("satin")), (wing, painted("shirt")), rose,
)

# --- Space suit: a white shell, ribbed joints, a round light and two hoses ---
orbit = np.sqrt(x ** 2 + (z + 1) ** 2) - 14.5
locking = orbit ** 2 + (y + 27.5) ** 2 <= 3.1 ** 2
ring_tone = np.where(np.round(angle * 6) % 6 == 0, T["light"], T["spaceTrim"])
shell = grow(torso, 2) & (~sleeve | (np.round(arm) > 5)) | (torso & sleeve) | (grow(torso, 1) & sleeve & (np.round(y) % 3 != 0))
lamp = np.sqrt(x ** 2 + (y + 42) ** 2)
lamp_ring = lifted(torso, 1, 4) & front & (lamp <= 7.4)
hoses = rod((6, -44, 14), (15, -47, 13), 1.7, 1.7, mirror=True) | rod((15, -47, 13), (19, -38, 9), 1.7, 1.7, mirror=True) | rod((19, -38, 9), (16, -31, 5), 1.7, 1.7, mirror=True)
space = joined(
    (shell, painted("space", (sleeve & (np.round(arm) <= 5), "spaceTrim"), ((ax >= 24) & ~sleeve & (y > -36), "space"))),
    (hoses, painted("metal", (np.round(y + x) % 3 == 0, "spaceTrim"))),
    (lamp_ring, painted("spaceTrim", (lamp <= 5.4, "tux"), (lamp <= 4.2, "light"), (lamp <= 1.6, "badge"))),
)

# --- Hoodie: the hood lies behind the neck, two strings, the badge of the page ---
hood_way = np.abs(np.arctan2(x, z + 2))
hood = (np.sqrt((x / 1.12) ** 2 + (z + 3) ** 2) - 12.5) ** 2 / 4.6 ** 2 + (y + 27 - np.clip(hood_way - 1, 0, 3) * 2.2) ** 2 / 5.2 ** 2 <= 1
hood &= ~((hood_way < 0.24) & (y > -31 + ax))
strings = lifted(torso, 1, 3.2) & front & (np.abs(ax - 4 - (y + 32) * 0.05) <= 0.8) & (y <= -31) & (y >= -43 - (x > 0) * 2)
LOGO = ("..####..", ".######.", ".######.", ".######.", "..####..", "..####..", ".######.", "########")
logo = np.zeros(x.shape, bool)
for row, text in enumerate(LOGO):
    for column, sign in enumerate(text):
        if sign == "#":
            logo |= (np.round(x - 9) == column) & (np.round(-37 - y) == row)
logo &= lifted(torso, 0, 2.4) & front
hoodie = joined(
    (grow(torso, 1.6), painted("scarf", (seam, "hatBand"))),
    (lifted(torso, 0, 2.6) & front & (ax <= 14 + (-45 - y) * 0.5) & (y <= -47), painted("hatBand")),
    (hood, painted("scarf", (np.sqrt(x ** 2 + (z + 3) ** 2) < 11.4, "lens"))),
    (strings, painted("shirt")), (logo, painted("light")),
)

# --- Armour: a breastplate, layers on the shoulders, gold edges ---
plate = grow(torso, 2) & ~sleeve
ridge = lifted(torso, 0, 3.2) & front & (ax <= 1) & (y <= -33)
gorget = np.abs(np.sqrt((x / 1.05) ** 2 + (z + 2) ** 2) - 12) <= 2.6
gorget &= (y >= -31 - (z > 0) * (6 - ax * 0.4).clip(0, 9)) & (y <= -24)
pieces = [(grow(torso, 1) & sleeve, painted("metal", (np.round(y) % 4 == 0, "satin"))), (plate, painted("metal", (np.abs(arm) <= 1.6, "gold")))]
for k in range(3):
    guard = blob(27, -36 - k * 4.4, -1, 9.4 - k * 0.6, 6.4, 13.5 - k * 0.6, 2.2, mirror=True) & (y >= -40 - k * 4.4)
    pieces.append((guard, painted("metal", (guard & (y <= -39 - k * 4.4), "gold"))))
jewel = lifted(torso, 0, 4) & front & (ax * 0.8 + np.abs(y + 39) <= 3.6)
armour = joined(*pieces, (ridge, painted("frame")), (gorget, painted("metal", (y >= -25, "gold"))),
                (jewel, painted("gold", (ax * 0.8 + np.abs(y + 39) <= 2.4, "badge"))))

# --- Cape: open in front, a high collar, a clasp ---
falls = grow(torso, 2.4) & ((ax > 5 + (-30 - y) * 0.42 + np.sin(y * 0.5) * 0.6) | ~front)
folds_ = np.sin(x * 0.9 + y * 0.06) > 0.62
standing = np.sqrt((x / 1.05) ** 2 + (z + 2) ** 2)
stand = (standing > 13 + (y + 30) * 0.16) & (standing < 15.4 + (y + 30) * 0.16) & (y >= -33) & (y <= -15 - 5 * (hood_way < 1.1)) & (hood_way > 0.62)
hem_ = falls & front & (ax <= 7.4 + (-30 - y) * 0.42)
clasp = blob(0, -31, 11, 6.6, 1.6, 2.4) | blob(0, -31, 12, 3, 3, 2.6)
cape = joined(
    (falls & ~(folds_ & ~grow(torso, 1.6)), painted("scarf", (folds_, "hatBand"), (hem_, "gold"))),
    (stand, painted("scarf", (standing < 14.2 + (y + 30) * 0.16, "satin"), ((y >= -16.5 - 5 * (hood_way < 1.1)), "gold"))),
    (clasp, painted("gold", (blob(0, -31, 14, 1.7, 1.7, 2), "badge"))),
)

# --- Puffer jacket: thick rings and a zip ---
step_ = (y + 0.10 * ax * (ax < 21)) % 8
puffer_body = torso | (grow(torso, 1) & (step_ >= 1)) | (grow(torso, 2) & (step_ >= 2)) | (grow(torso, 3) & (step_ >= 3) & (step_ < 7))
puffer_neck = (np.sqrt((x / 1.08) ** 2 + (z + 2) ** 2) - 12) ** 2 / 3.6 ** 2 + ((y + 25) % 5 - 2.5) ** 2 / 3 ** 2 <= 1
puffer_neck &= (y >= -31) & (y <= -20)
zip_ = grow(torso | puffer_neck, 3.6) & front & (ax <= 0.8) & (y <= -21) & (z > 6)
puffer = joined(
    (puffer_body, painted("shirt", (step_ < 1.5, "metal"), ((y > -39 - ax * 0.02) & (y < -30), "scarf"))),
    (puffer_neck, painted("scarf")), (zip_, painted("satin", (np.round(y) % 2 == 0, "light"))),
)

# --- How they lie when nobody wears them ----------------------------------
packet = pile(13, 14, 4.4)
face = z >= 3
flaps = np.abs(ax - 9.4) <= 0.6  # where the sleeves are folded in


def on_front(where, height=1.6):
    return where & (z >= 3) & (z <= 4.4 + height)


v = ax <= np.clip((y + 3) * 0.42, 0, 9)
tuxedo_there = joined(
    (packet, painted("tux", (flaps & face, "satin"), (v & face, "shirt"), ((ax <= 0.6) & v & face & (np.round(y) % 4 == 0), "tux"), ((ax <= 0.8) & face & (np.abs(y + 6) % 4 < 1), "gold"))),
    (on_front(~v & (ax <= np.clip((y + 3) * 0.42, 0, 9) + 3.4) & (y >= -3) & (y <= 13)), painted("satin")),
    (on_front((np.abs(y - 11) <= 0.8 + np.clip(ax - 1, 0, 9) * 0.5) & (ax <= 6), 3), painted("satin", (ax <= 1, "tux"))),
    flower(8, 0, 6, 3.2, 0, "badge", "light"),
)
around_ = np.sqrt(x ** 2 + (y - 4) ** 2)
space_there = joined(
    (packet, painted("space", (flaps & face, "spaceTrim"), ((ax > 11) & (np.round(y) % 3 == 0), "spaceTrim"))),
    ((np.abs(around_ - 8) <= 2) & (np.abs(z - 5.5) <= 2.2), painted("spaceTrim", (np.round(np.arctan2(y - 4, x) * 4) % 5 == 0, "light"))),
    (on_front(np.sqrt(x ** 2 + (y + 9) ** 2) <= 3.6), painted("tux", (np.sqrt(x ** 2 + (y + 9) ** 2) <= 2.2, "light"))),
)
small_logo = np.zeros(x.shape, bool)
for row, text in enumerate(LOGO):
    for column, sign in enumerate(text):
        if sign == "#":
            small_logo |= (np.round(x + 4) == column) & (np.round(-4 - y) == row)
bag = blob(0, 9, 3, 10, 6.4, 5, 2.4)
hoodie_there = joined(
    (packet, painted("scarf", (flaps & face, "hatBand"))),
    (bag & ~blob(0, 9.6, 7.6, 6.6, 3.6, 3), painted("scarf", (blob(0, 9.6, 7, 7.2, 4.2, 4), "lens"))),
    (on_front((np.abs(ax - 3 - (y - 3) * 0.1) <= 0.7) & (y <= 4) & (y >= 0 - (x > 0) * 2), 2.4), painted("shirt")),
    (on_front(small_logo, 0.9), painted("light")),
)
breast = blob(0, 0, -2, 12, 14, 8, 2.6) & ~blob(0, 16, 2, 6.6, 6, 14) & ~blob(16.4, 6, 0, 5, 7, 20, 2, mirror=True)
breast_edge = breast & ~moved((breast, breast.astype(int)), (0, 0, 0), 0.86)[0] & (z > -6)
guards = rod((10.5, 9, 2), (13.5, 3, 2), 4.4, 3.6, mirror=True)
armour_there = joined(
    (breast & (z >= -5), painted("metal", (breast_edge & (np.sqrt(x ** 2 + y ** 2) > 11), "gold"), ((ax <= 0.8) & (z > 2), "frame"))),
    (guards, painted("metal", (np.abs((y - 6) - (ax - 12) * 0.4) % 4 < 1, "gold"))),
    (on_front(ax * 0.8 + np.abs(y - 1) <= 3.6, 3.4) & (z > 4), painted("gold", (ax * 0.8 + np.abs(y - 1) <= 2.2, "badge"))),
)
radius_ = np.sqrt(y ** 2 + z ** 2)
curled = (radius_ <= 7) & (ax <= 16) & ~((ax > 15) & ((radius_ / 7 * 3 - np.arctan2(y, z) / (2 * np.pi)) % 1 < 0.3) & (radius_ > 1))
belts = (radius_ <= 7.8) & (np.abs(ax - 9) <= 1.4)
cape_there = joined(
    (curled, painted("scarf", (np.abs(ax - 15) < 0.7, "gold"), (np.round(np.arctan2(y, z) * 5) % 5 == 0, "hatBand"))),
    (belts, painted("satin")), (blob(9, 0, 7.4, 2, 2, 1.6, 4, mirror=True), painted("gold")),
)
neck_in = 1 - 0.5 * np.exp(-((y - 9.5) / 2) ** 2)
sack = (np.sqrt(x ** 2 + z ** 2) <= 9.6 * neck_in * (1 + 0.05 * np.sin(y * 1.2))) & (y >= -13) & (y <= 13) & (blob(0, -1, 0, 11, 13, 11, 4) | (y > 8))
puffer_there = joined(
    (sack, painted("shirt", (np.round(y) % 5 == 0, "metal"), (y > 9.5, "scarf"), (y < -9, "scarf"))),
    ((np.abs(np.sqrt(x ** 2 + z ** 2) - 5.6) <= 1.2) & (np.abs(y - 9.5) <= 1), painted("light")),
    (rod((2, 9, 6), (4, 3, 10), 0.8, 0.8) | rod((-1, 9, 6), (1, 2, 10.4), 0.8, 0.8), painted("light")),
    ((ax <= 4) & (np.abs(y + 3) <= 2.4) & (z > 6) & (np.sqrt(x ** 2 + z ** 2) <= 10.8), painted("badge")),
)

SUITS = {
    "tuxedo": {"worn": tuxedo, "packed": tuxedo_there},
    "space": {"worn": space, "packed": space_there},
    "hoodie": {"worn": hoodie, "packed": hoodie_there},
    "armour": {"worn": armour, "packed": armour_there},
    "cape": {"worn": cape, "packed": cape_there},
    "puffer": {"worn": puffer, "packed": puffer_there},
}
# Pieces that make room for something thick or long around the neck. covered_by: for what.
TRIMS = {
    "space": {"worn": (locking, ring_tone), "covered_by": ["knit", "bandana"]},
    "tuxedo": {"worn": (bow, painted("satin")), "covered_by": ["knit", "bandana", "tie"]},
}
# How things around the neck lie on each of them, see Base in necks.py.
FITS = {
    "tuxedo": {"collar": 10.4},
    "space": {"collar": 17.6},
    "hoodie": {"over": hood},
    "armour": {"collar": 14.6},
    "cape": {"over": stand, "cloak": falls | clasp},
    "puffer": {"collar": 15.6},
}
for name, fit in FITS.items():
    fit["solid"] = SUITS[name]["worn"][0]
