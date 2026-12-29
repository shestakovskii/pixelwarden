"""Hats. They are grown from his head, so they sit on it."""
from base import *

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


# A bucket hat: soft, with a brim that hangs down.
far = np.sqrt(x ** 2 + ((z + 1) * 0.95) ** 2)
bucket_top = (far <= 17.4 - np.clip(y - 13, 0, 20) * 0.16) & hat_line & (y <= 25) | (grow(cranium, 1.8) & hat_line & (y < 24))
bucket_brim = (far >= 15) & (far <= 24) & (np.abs(y - 14 + (far - 16) * 0.85 - 0.18 * z) <= 1.1)
bucket = bucket_top | bucket_brim
bucket_tone = painted("scarf", (bucket_brim & (far > 22.4), "scarfStripe"), (bucket_top & (np.abs(y - 16 - 0.18 * z) <= 0.6), "scarfStripe"),
                      (bucket_top & (z > 8) & (np.abs(x) + np.abs(y - 20.5) <= 2.6), "scarfStripe"))

# A cowboy hat: white, for a guard. The crown is pinched, the brim curls up at the sides.
pinch = 33 - 6 * np.exp(-(x / 4.5) ** 2) - 0.10 * np.clip(-z, 0, 20)
narrow = np.clip(y - 18, 0, 20)
cowboy_top = ((x / (15.6 - narrow * 0.22)) ** 2 + ((z + 1) / (17 - narrow * 0.12)) ** 2 <= 1) & hat_line & (y <= pinch)
cowboy_top |= grow(cranium, 1.8) & hat_line & (y < 20)
curl = np.round(10 + 0.10 * z + np.clip(ax - 15, 0, 14) ** 1.75 * 0.16)
cowboy_brim = ((x / 28) ** 2 + ((z + 1) / 25) ** 2 <= 1) & (y >= curl) & (y <= curl + 1 + (ax > 21))
cowboy = cowboy_top | cowboy_brim
cowboy_band = cowboy_top & ~cowboy_brim & (y <= 15.5 + 0.1 * z)
cowboy_tone = painted("shirt", (cowboy_band, "hatBand"), (cowboy_band & (z > 8) & (ax <= 2), "gold"))

# A beret, pulled to one side.
beret = blob(-4, 19.5, -2, 21, 6.2, 19.5, 2.3) & (y > 11 + 0.2 * z - x * 0.05) | (grow(cranium, 1.8) & hat_line & (y < 20))
stalk = rod((-4, 25, -2), (-3, 29, -2), 1.2, 0.9)
beret_band = grow(cranium, 2.6) & hat_line & (y <= 13 + 0.2 * z)
beret |= stalk | beret_band
beret_tone = painted("scarf", (stalk | beret_band, "hat"))

# A chef's hat.
chef_band = ((x / 16) ** 2 + ((z + 1) / 17.4) ** 2 <= 1) & hat_line & (y <= 22)
puff = blob(0, 29, -1, 15, 8, 15, 2.4)
for k in range(8):
    a = k * np.pi / 4 + 0.2
    puff |= blob(12.5 * np.sin(a), 28.5 + (k % 2), 12.5 * np.cos(a) - 1, 7.6, 7.4, 7.6)
chef = chef_band | puff
chef_tone = painted("shirt", (chef_band & (np.round(angle * 10) % 4 == 0), "metal"), (chef_band & (y <= 12.6 + 0.2 * z), "badge"))

# A hat for the New Year.
santa_cone = grow(cranium, 2.4) & hat_line
for a, b, r0, r1 in (((0, 16, -1), (4, 28, -1), 15, 9), ((4, 28, -1), (14, 34, 0), 9, 5), ((14, 34, 0), (23, 26, 2), 5, 2.6)):
    santa_cone |= rod(a, b, r0, r1) & hat_line
fluff = noise > 0.35
santa_edge = grow(cranium, 4.6) & hat_line & (y <= 16 + 0.2 * z) & (grow(cranium, 3.6) | fluff)
santa_ball = blob(24.5, 21, 2, 5, 5, 5) & (blob(24.5, 21, 2, 4, 4, 4) | fluff)
santa = santa_cone | santa_edge | santa_ball
santa_tone = painted("scarf", (santa_edge | santa_ball, "shirt"))

# A party hat: a paper cone with a spiral.
party_cone = (np.sqrt(x ** 2 + (z + 1) ** 2) <= np.clip((43 - y) * 0.46, 0, 99)) & (y >= 19 + 0.05 * z) & (y <= 43)
party_ball = blob(0, 42, -1, 3.6, 3.6, 3.6) & (fluff | blob(0, 42, -1, 2.6, 2.6, 2.6))
party = party_cone | party_ball
party_tone = painted("hatBand", (party_cone & (np.round(angle * 4.8 + y * 1.1) % 6 < 2), "shirt"), (party_ball, "gold"))

# A helmet with horns.
helmet_band = grow(cranium, 4) & hat_line & ((y <= 14 + 0.2 * z) | (ax <= 1.6))
rivets = grow(cranium, 4.8) & hat_line & (np.abs(y - 12 - 0.2 * z) <= 0.9)
rivets &= (np.round(angle * 4) % 2 == 0) & (np.abs(angle * 4 - np.round(angle * 4)) < 0.24)
horns = np.zeros(x.shape, bool)
for a, b, r0, r1 in (((16, 16, -1), (25, 19, -1), 4, 3.4), ((25, 19, -1), (29, 27, -1), 3.4, 2.2), ((29, 27, -1), (28, 35, -1), 2.2, 0.7)):
    horns |= rod(a, b, r0, r1, mirror=True)
cuffs = rod((16, 16, -1), (19, 17, -1), 4.9, 4.7, mirror=True)
viking = (grow(cranium, 2.8) & hat_line) | helmet_band | rivets | horns | cuffs
viking_tone = painted("metal", (horns, "shirt"), (cuffs | helmet_band, "gold"), (rivets, "badge"))

# Ears on a band.
hoop_ = np.sqrt((x / 17) ** 2 + ((y - 4) / 21) ** 2)
ear_band = (hoop_ > 0.95) & (hoop_ < 1.06) & (y >= 5) & (np.abs(z + 1) <= 1.4)
ear_side = (ax - 11) * 0.9 - (y - 21) * 0.3
ear_up = (y - 21) * 0.9 + (ax - 11) * 0.3
ears_ = (ear_up >= -2) & (np.abs(ear_side) <= (15 - ear_up) * 0.46) & (np.abs(z + 1) <= 2) & (ax > 3)
inner = ears_ & (np.abs(ear_side) <= (11 - ear_up) * 0.42) & (ear_up > 1)
ears = (ear_band | ears_) & ~(inner & (z >= 1))
ears_tone = painted("satin", (inner, "badge"))

# A halo.
halo = (np.sqrt(x ** 2 + (z + 1) ** 2) - 14) ** 2 + (y - 32 - 0.16 * z) ** 2 <= 2.2 ** 2
halo_tone = painted("gold", (np.round(angle * 5) % 8 == 0, "light"))

# A wreath: the flowers of the page.
PETALS = ("badge", "shirt", "light")
pieces = [(grow(cranium, 2) & ~cranium & (np.abs(y - 13 - 0.2 * z) <= 1.4), painted("scarf"))]
for k in range(12):
    a = k * np.pi / 6
    px, pz = 17 * np.sin(a), 18.4 * np.cos(a) - 1
    pieces.append(flower(px, 14 + 0.2 * pz + k % 2, pz, 4.6 if k % 2 else 5.4, a, PETALS[k % 3]))
wreath = joined(*pieces)

# A guard's helmet: a smooth shell, a thick edge, a shield over the forehead and a crest from front to back.
guard_shell = skull & hat_line
guard_edge = grow(cranium, 3.8) & hat_line & (y <= 13 + 0.2 * z)
cheeks = grow(cranium, 3.6) & ~grow(cranium, 1.6) & (ax > 10) & (z >= 2) & (z <= 10) & (y > -7 + np.abs(z - 6) * 0.7) & ~hat_line
arch_ = np.sqrt((y - 6) ** 2 + ((z + 1) * 0.94) ** 2)
crest = (ax <= 1.7) & (arch_ >= 16) & (arch_ <= 24.5 - np.clip(z - 6, 0, 20) * 0.35) & (y > 15 + 0.2 * z)
crest &= (z < 9) | (y > 23)  # the shield stays free
crest_foot = (ax <= 2.6) & (arch_ <= 18.8) & (arch_ >= 16) & (y > 14 + 0.2 * z)
emblem = np.clip((21.5 - y) * 0.22, 0, 1) * 4.6 * np.clip((y - 9.5) / 6, 0, 1) ** 0.6
shield_ = grow(cranium, 4.8) & (z > 6) & (y >= 10) & (y <= 21.5) & (ax <= emblem + 0.5)
shield_in = shield_ & (y >= 12.4) & (y <= 19.6) & (ax <= emblem - 1.4)
helmet = guard_shell | guard_edge | cheeks | crest | crest_foot | shield_
helmet_tone = painted("metal", (guard_edge | cheeks, "satin"), (crest, "scarf"), (crest & (np.round(np.arctan2(z + 1, y - 6) * 16) % 4 == 0), "scarfStripe"),
                      (crest_foot, "satin"), (shield_, "gold"), (shield_in, "badge"))

# A planet and its moon on a ring around his head.
tilt = y - 17 - 0.3 * x + 0.1 * z
far_ = np.sqrt(x ** 2 + ((z + 1) * 0.98) ** 2)
track = ((far_ - 22.5) ** 2 + (tilt * 0.96) ** 2 <= 1.25 ** 2)


def on_track(degrees, size):
    a = np.radians(degrees)
    px, pz = 22.5 * np.sin(a), 22.5 * np.cos(a) - 1
    return blob(px, 17 + 0.3 * px - 0.1 * pz, pz, size, size, size), y - 17 - 0.3 * px + 0.1 * pz


planet, planet_up = on_track(52, 6.2)
moon, _ = on_track(-62, 3)
orbit = track | planet | moon
orbit_tone = painted("metal", (np.round(np.arctan2(x, z + 1) * 9) % 7 == 0, "light"), (planet, "badge"),
                     (planet & (np.abs(planet_up + x * 0.12 - 4) <= 1.1), "light"), (planet & (planet_up + x * 0.12 < -0.5), "hatBand"), (moon, "gold"))

# --- How they lie when nobody wears them ----------------------------------
HAT_FLOOR = head & ~grow(~head, 1) & hat_line & (y <= 10.2 + 0.2 * z)  # nobody looks into an empty shell


def off(piece, open_=False):
    """The hat without a head in it, as it can be bent."""
    solid = piece[0] & ~head
    return (solid, piece[1]) if open_ else (solid | HAT_FLOOR, np.where(HAT_FLOOR & ~solid, T["tux"], piece[1]))


def squashed(piece, share, low=12, lean=0.0, arch=0.0, size=0.9, **how):
    """Pressed down to a share of its height above `low`, the top pushed aside, the brim arched."""
    def find(px, py, pz):
        up = py + arch * px ** 2 - low
        return px - lean * np.clip(py - low, 0, 99), low + up / np.where(up > 0, share, 1), pz
    return moved(bent(off(piece), find), (0, low + 2, 0), size, **{"nod": 16, "roll": 6, **how})


def soft(piece, *how, **more):
    return {"worn": piece, "packed": squashed(piece, *how, **more)}


def firm(piece, packed):
    """A thing that is open at the bottom, so it needs no floor."""
    return {"worn": piece, "packed": packed, "open": True}


pillow = blob(0, -9, 0, 15, 5.4, 13, 3)
crown_there = [np.roll(part, 3, 1) for part in moved(off((royal, royal_tone), True), (0, 18, -1), 0.72, nod=12)]
phones_there = bent(off((phones, phones_tone), True), lambda px, py, pz: (px * 1.75, py + 0.012 * px ** 2 * (py > 8), pz))
ears_there = bent((ears, ears_tone), lambda px, py, pz: (px * 1.4, py, pz))
pieces = [((np.abs(np.sqrt(x ** 2 + y ** 2) - 11) <= 1.6) & (np.abs(z) <= 1.6), painted("scarf"))]
for k in range(9):
    a = k * 2 * np.pi / 9
    pieces.append(flower(11 * np.sin(a), 11 * np.cos(a), 1, 4.6 if k % 2 else 5.4, 0, PETALS[k % 3]))

HATS = {
    "cap": soft((cap, cap_tone), 0.62, arch=0.018, turn=-24),
    "tophat": soft((tophat, tophat_tone), 0.2, nod=26, size=0.8),
    "beanie": soft((beanie, beanie_tone), 0.6, lean=1.1, roll=-8),
    "wizard": soft((wizard, wizard_tone), 0.5, lean=1.3, size=0.78),
    "bucket": soft((bucket, bucket_tone), 0.6, arch=0.02, roll=-10, size=0.82),
    "cowboy": soft((cowboy, cowboy_tone), 0.72, arch=0.012, roll=-12, size=0.72),
    "beret": soft((beret, beret_tone), 0.9, arch=0.035, roll=10, size=0.85),
    "chef": soft((chef, chef_tone), 0.55, lean=0.5, roll=-8, size=0.85),
    "santa": soft((santa, santa_tone), 0.55, lean=0.3, roll=8, size=0.74),
    "viking": soft((viking, viking_tone), 1, roll=-16, size=0.7, low=16),
    "headphones": firm((phones, phones_tone), moved(phones_there, (0, 11, 0), 0.95, roll=14)),
    "crown": firm((royal, royal_tone), joined((pillow, painted("scarf", (np.abs(y + 9) <= 0.7, "gold"))), crown_there)),
    "party": firm((party, party_tone), moved((party, party_tone), (0, 31, -1), 0.95, roll=-38, nod=10)),
    "ears": firm((ears, ears_tone), moved(ears_there, (0, 20, -1), roll=12)),
    "halo": firm((halo, halo_tone), moved((halo, halo_tone), (0, 32, -1), 0.9, nod=52, roll=8)),
    "wreath": firm(wreath, joined(*pieces)),
    "helmet": soft((helmet, helmet_tone), 1, roll=-12, size=0.86, low=16, turn=-30),
    "orbit": firm((orbit, orbit_tone), moved((orbit, orbit_tone), (0, 17, -1), 0.66, nod=30, roll=-8)),
}
