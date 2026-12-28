"""What he wears around his neck."""
from base import *

angle = np.arctan2(x, z + 1)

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


# A bandana: a dotted triangle on the chest.
collar_ = np.sqrt((x / 1.05) ** 2 + (z + 2) ** 2)
bandana_roll = (collar_ - 11.5) ** 2 + ((y + 26.5) * 0.95) ** 2 <= 3.2 ** 2
bandana_cloth = grow(torso, 3) & ~torso & front & (y <= -26) & (ax <= (y + 47) * 0.82)
bandana = bandana_roll | bandana_cloth
dots = (np.abs(x % 6 - 3) + np.abs((y + 3 * (np.floor(x / 6) % 2)) % 6 - 3) <= 1.2)
bandana_edge = bandana_cloth & (ax > (y + 47) * 0.82 - 2.2)
bandana_tone = painted("scarf", (dots, "scarfStripe"), (bandana_edge, "scarfStripe"), (bandana_roll & (np.round(angle * 9) % 5 == 0), "hatBand"))


def along(low, wide_, high=-29.5):
    """How far a place on the chest is from a line that hangs around the neck."""
    return y - (low + (high - low) * (ax / wide_) ** 2.2)


# A gold chain with a square of the logo.
line_ = along(-41, 13)
chain = grow(torso, 3) & ~grow(torso, 1) & front & (np.abs(line_) <= 1.5) & (y <= -28)
chain &= ~((np.abs(line_) <= 0.5) & (np.round(x) % 3 == 0) & (ax < 9))
pendant = grow(torso, 4.4) & ~grow(torso, 1) & front & (ax <= 4) & (np.abs(y + 46) <= 4)
gem = pendant & (ax <= 2) & (np.abs(y + 46) <= 2)
chain |= pendant
chain_tone = painted("gold", (gem, "badge"))

# A tie.
knot_ = blob(0, -31, 11.5, 3.4, 3, 3.6, 3)
tie_wide = np.where(y > -46, 2 + (-33 - y) * 0.24, np.clip((y + 52.5) * 0.8, 0, 9))
tie_cloth = grow(torso, 3) & ~grow(torso, 0.5) & front & (y <= -33) & (y > -53) & (ax <= tie_wide)
tie = knot_ | tie_cloth
tie_tone = painted("scarf", (tie_cloth & ((x + y) % 6 < 2), "scarfStripe"))

# Flowers around the neck.
pieces = []
for k in range(-6, 7):
    share = k / 6
    px, py = 13.5 * np.sin(share * np.pi / 2), -44 + 16 * abs(share) ** 2.4
    pieces.append(flower(px, py, front_at(torso, px, min(py, -32)) + 1.5, 4.6 if k % 2 else 5.2, 0, ("badge", "shirt", "light")[k % 3]))
garland = joined(*pieces)


# --- How they lie when nobody wears them ----------------------------------
wool, wool_layer = coil(12, 3.4, 5, tail=5)
wool &= ~((x > 15) & (np.round(z) % 2 == 0))  # the fringe
wool_tone = np.where((wool_layer < 0.42) & (z > 3) | (np.abs(np.abs(z) - 1.6) < 0.8) & (z < 4), T["scarfStripe"], T["scarf"])
silk, silk_layer = coil(8.5, 3.6, 3.4, tail=8)
silk_tone = np.where((silk_layer < 0.42) & (z > 2) | (np.round(x + z) % 6 < 2) & (y < -6), T["scarfStripe"], T["scarf"])
wrapped = pile(11, 9, 2.6) & (y <= 9 - ax * 0.35)
wrapped_tone = painted("scarf", (dots, "scarfStripe"), (np.abs(y - 6.6 + ax * 0.35) <= 1, "scarfStripe"))
coils = np.zeros(x.shape, bool)
for k, (cx, cy, r) in enumerate(((0, 0, 10), (1.5, -1, 8), (-1, 1.5, 6))):
    coils |= (np.abs(np.sqrt((x - cx) ** 2 + (y - cy) ** 2) - r) <= 1.1) & (np.abs(z - k * 1.5 + 2) <= 1.1)
coils &= ~((np.round(np.arctan2(y, x) * 9) % 3 == 0) & (z > 1.5))
square = (ax <= 4) & (np.abs(y + 1) <= 4) & (z >= 1) & (z <= 4)
bands = (np.abs(ax - 3.4 - (y + 2) * 0.16) <= 2.4) & (y >= -1) & (y <= 12) & (np.abs(z + 1) <= 1.6)
bands |= (ax <= 6) & (y >= 11) & (y <= 13) & (np.abs(z + 1) <= 1.6)
coin = (np.sqrt(x ** 2 + (y + 5) ** 2) <= 7.4) & (np.abs(z - 1) <= 1.6)
star = coin & (z > 1.5) & (np.abs(x) ** 0.7 + np.abs(y + 5) ** 0.7 <= 4.4 ** 0.7)
rim_line = coin & (np.sqrt(x ** 2 + (y + 5) ** 2) >= 6.4)
pieces = [flower(10 * np.sin(k * np.pi / 5), 10 * np.cos(k * np.pi / 5), k % 2, 5, 0, ("badge", "shirt", "light")[k % 3]) for k in range(10)]

NECKS = {
    "knit": {"worn": (scarf, scarf_tone), "packed": (wool, wool_tone)},
    "medal": {"worn": (medal, medal_tone), "packed": (bands | coin, painted("scarf", (bands & (np.abs(ax - 3.4 - (y + 2) * 0.16) <= 0.7), "scarfStripe"), (coin, "gold"), (star, "badge"), (rim_line, "gold")))},
    "bandana": {"worn": (bandana, bandana_tone), "packed": (wrapped, wrapped_tone)},
    "chain": {"worn": (chain, chain_tone), "packed": (coils | square, painted("gold", (square & (ax <= 2) & (np.abs(y + 1) <= 2), "badge")))},
    "tie": {"worn": (tie, tie_tone), "packed": (silk, silk_tone)},
    "garland": {"worn": garland, "packed": joined(*pieces)},
}
