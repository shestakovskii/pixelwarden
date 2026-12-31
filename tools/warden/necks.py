"""What he wears around his neck. Every thing is cut anew for each suit, so it lies on the cloth and never in it."""
from suits import FITS, TRIMS
from base import *

angle = np.arctan2(x, z + 1)
dots = (np.abs(x % 6 - 3) + np.abs((y + 3 * (np.floor(x / 6) % 2)) % 6 - 3) <= 1.2)
BARE = {"solid": np.zeros(x.shape, bool)}


class Base:
    """What a thing lies on: him alone, or him in a suit. name: of the thing, some of them take the place of a trim."""

    def __init__(self, suit=None, name=None):
        fit = FITS[suit] if suit else BARE
        self.suit = suit
        self.over = fit.get("over", BARE["solid"])  # a hood or a high collar lies on top of everything
        self.cloak = fit.get("cloak")  # an open one: what is thin goes under it
        self.collar = fit.get("collar", 0)  # how far from the middle it reaches
        self.solid = torso | neck | (fit["solid"] & ~self.over)
        if suit in TRIMS and name not in TRIMS[suit]["covered_by"]:
            self.solid |= TRIMS[suit]["worn"][0]
        self.shells = {}
        self.smooth = closed(self.solid, 3)
        self.rise = max(top_at(self.smooth, 13, -1) - top_at(torso, 13, -1), 0)

    def beneath(self):
        """For what is thin: under an open cape it lies on him, and the cape still covers it."""
        if self.cloak is not None:
            self.smooth, self.shells, self.collar = closed(torso | neck, 3), {}, 0
        return self

    def grown(self, radius):
        if radius not in self.shells:
            self.shells[radius] = grow(self.smooth, radius)
        return self.shells[radius]

    def shell(self, low, high):
        """From `low` cubes over the cloth to `high`."""
        return self.grown(high) & ~self.grown(low)

    def cut(self, solid, tone):
        """Without what the suit covers."""
        return solid & ~self.solid & ~self.over, tone


def closed(solid, radius):
    """The solid without its narrow gaps: cloth does not sink into them."""
    return solid | ~grow(~grow(solid, radius), radius)


def top_at(solid, px, pz):
    column = solid[int(round(px)) + 42, :, int(round(pz)) + 28] & (y[0, :, 0] < -20)
    return float(y[0, :, 0][column].max()) if column.any() else -40.0


def loop(base, low, wide_, power, lift=0.6):
    """A line that hangs around the neck, from its lowest point in front to the middle of the back, as places on the cloth."""
    # Around a collar, not through it.
    wide_ = max(wide_, base.collar + 2)
    behind = max(-14.0, -max(base.collar + 2, 11.5))
    high = top_at(base.smooth, wide_, -1)
    spots = []
    for share in np.linspace(0, 1, 140):
        across = wide_ * np.sin(share * np.pi)
        if share <= 0.5:
            up = min(low + (high - low) * (across / wide_) ** power, high)
            spots.append((across, up, front_at(base.smooth, across, up) + lift))
            turn_ = spots[-1][2]  # here the line leaves the front
        else:
            deep = turn_ + (behind - turn_) * -np.cos(share * np.pi)
            spots.append((across, top_at(base.smooth, across, deep) + lift, deep))
    spots = np.array(spots)
    for axis in (1, 2):  # no steps
        padded = np.pad(spots[:, axis], 6, mode="edge")
        spots[:, axis] = np.convolve(padded, np.ones(13) / 13, "valid")
    return spots


def thread(base, spots):
    """For every place of the grid how far it is from the line, and how far along the line that is (0 in front)."""
    close = base.grown(4) & ~base.solid & (y < -15)  # nowhere else is anything of it
    px, py, pz = ax[close], y[close], z[close]
    way = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(spots, axis=0), axis=1))])
    away, along_ = np.full(px.shape, 99.0), np.zeros(px.shape)
    for start, end, passed in zip(spots, spots[1:], way):
        d = end - start
        size = max(d @ d, 1e-6)
        t = np.clip(((px - start[0]) * d[0] + (py - start[1]) * d[1] + (pz - start[2]) * d[2]) / size, 0, 1)
        gap = np.sqrt((px - start[0] - t * d[0]) ** 2 + (py - start[1] - t * d[1]) ** 2 + (pz - start[2] - t * d[2]) ** 2)
        nearer = gap < away
        away, along_ = np.where(nearer, gap, away), np.where(nearer, passed + t * np.sqrt(size), along_)
    whole = np.full(x.shape, 99.0), np.zeros(x.shape)
    whole[0][close], whole[1][close] = away, along_
    return whole


def roll(base, half):
    """A thick ring around the neck, and around the collar of the suit if there is one."""
    push = max(base.collar - 13.5, 0)
    tube = np.sqrt((x / 1.05) ** 2 + (z + 2) ** 2) - 11.5 - push / 2
    return (tube / (half + push / 2)) ** 2 + ((y + 26.5 - base.rise) / (half * 1.06)) ** 2 <= 1


def under_cloak(base, solid):
    """Thin things lie on his chest, and an open cape on them."""
    return solid & ~((base.cloak & front).any(axis=2, keepdims=True) & front) if base.cloak is not None else solid


# --- Scarf --------------------------------------------------------------
def knit(base):
    ring_ = roll(base, 3.6) & (y >= -31 + base.rise) & (y <= -22 + base.rise)
    skirt = (np.sqrt((x / 1.05) ** 2 + (z + 2) ** 2) + np.abs(y + 30) * 0.4 <= 14.5) & (y >= -31) & (y <= -22)
    tail = base.grown(3) & front & (x >= -11) & (x <= -4) & (y <= -28) & (y >= -48)
    tail &= ~((y == -48) & (x % 2 == 0))
    knot = blob(-7, -28 + base.rise / 2, max(11, front_at(base.smooth, -7, -31) + 2), 5, 4.4, 4)
    turns = np.where(tail & ~knot, y, np.round(angle * 9 + y * 0.5))
    return base.cut(ring_ | skirt | tail | knot, np.where(turns % 6 < 2, T["scarfStripe"], T["scarf"]))


# --- A medal on a ribbon that goes around the neck ---
def medal(base):
    base = base.beneath()
    away, _ = thread(base, loop(base, -42, 7.5 if base.cloak is not None else 10.5, 1.15, 1.8))
    ribbon = under_cloak(base, (away <= 2.4) & base.grown(2.2))
    round_ = np.sqrt(x ** 2 + (y + 44.5) ** 2)
    disc = base.shell(0, 4) & front & (round_ <= 5.6)
    tone = np.where(away <= 0.9, T["scarfStripe"], T["scarf"])
    tone[disc] = T["gold"]
    tone[disc & (np.abs(x) ** 0.7 + np.abs(y + 44.5) ** 0.7 <= 3.2 ** 0.7)] = T["badge"]
    return base.cut(ribbon | disc, tone)


# --- A bandana: a dotted triangle on the chest ---
def bandana(base):
    ring_ = roll(base, 3.2)
    cloth = base.shell(0, 3) & front & (y <= -26 + base.rise) & (ax <= (y + 47) * 0.82)
    edge = cloth & (ax > (y + 47) * 0.82 - 2.2)
    return base.cut(ring_ | cloth, painted("scarf", (dots, "scarfStripe"), (edge, "scarfStripe"), (ring_ & (np.round(angle * 9) % 5 == 0), "hatBand")))


# --- A gold chain with a square of the logo. Its links go all the way round, the clasp is behind ---
def chain(base):
    base = base.beneath()
    spots = loop(base, -41, 8.5 if base.cloak is not None else 13, 2.2)
    away, along_ = thread(base, spots)
    links = away <= np.where(along_ % 4 < 2.7, 1.7, 0.95)
    links |= (np.sqrt((x - spots[-1][0]) ** 2 + (y - spots[-1][1]) ** 2 + (z - spots[-1][2]) ** 2)) <= 2.7
    square = (ax <= 4) & (np.abs(y + 46) <= 4)
    pendant = base.shell(0, 4) & front & square
    gem = pendant & (ax <= 2) & (np.abs(y + 46) <= 2)
    return base.cut(under_cloak(base, links & ~(square & front)) | pendant, painted("gold", (gem, "badge")))


# --- A padlock on a cord ---
def padlock(up, low):
    """Its body, its arc and the hole of the key, for a front that is `up` high over the body's lower edge `low`."""
    over_ = up - low
    body = (ax <= 5.2) & (over_ >= 0) & (over_ <= 8) & ~((ax > 4.4) & ((over_ < 0.8) | (over_ > 7.2)))
    round_ = np.sqrt(x ** 2 + (np.clip(over_ - 10, 0, 99)) ** 2)
    arc = (over_ > 8) & (over_ < 14.4) & (round_ >= 2.2) & (round_ <= 4.2)
    hole = body & ((np.sqrt(x ** 2 + (over_ - 4.9) ** 2) <= 1.5) | (ax <= 0.6) & (over_ >= 2) & (over_ <= 5))
    return body, arc, hole


def lock(base):
    base = base.beneath()
    away, along_ = thread(base, loop(base, -40, 7.5 if base.cloak is not None else 11.5, 1.5))
    cord = under_cloak(base, away <= 1.35)
    body, arc, hole = padlock(y, -51)
    body, arc = body & base.shell(0, 4.4) & front, arc & base.shell(0.8, 3) & front
    hole &= body
    return base.cut(cord & ~(body | arc) | body | arc,
                    painted("scarf", (along_ % 4 < 1.4, "scarfStripe"), (arc, "metal"), (body, "gold"), (hole, "tux")))


# --- A tie: its band goes around the neck, under a collar ---
def tie(base):
    inside = base.suit in ("tuxedo", "cape")
    under = Base() if inside else base
    deep = front_at(under.smooth, 0, -31)
    knot = blob(0, -31, deep + 2, 3.4, 3, 3.6, 3)
    wide_ = np.where(y > -46, 2 + (-33 - y) * 0.24, np.clip((y + 52.5) * 0.8, 0, 9))
    if base.suit == "tuxedo":
        wide_ = np.minimum(wide_, 9.5 - (-30 - y) * 0.42)
    cloth = under.shell(0, 3) & front & (y <= -33) & (y > -53) & (ax <= wide_)
    band = grow(neck, 2) & ~neck & (y >= -30) & (y <= -27)
    if not base.suit:  # without a collar it is seen: it lies on him all around and goes down to the knot
        own = neck | figure
        band = grow(own, 2.3) & ~own & (np.abs(y + 21 + 0.55 * np.clip(z + 2, 0, 13)) <= 1.5)
    return base.cut(knot | cloth | band, painted("scarf", (cloth & ((x + y) % 6 < 2), "scarfStripe")))


# --- Flowers all around the neck ---
def garland(base):
    spots = loop(base, -44, 13.5, 2.4)
    way = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(spots, axis=0), axis=1))])
    count = int(round(way[-1] / 5))
    pieces = []
    for k in range(count + 1):
        i = int(np.argmin(np.abs(way - way[-1] * k / count)))
        for side in (1, -1) if 0 < k < count else (1,):
            turn = max(i / 139 * np.pi - 1.1, 0) * np.pi / (np.pi - 1.1) * side
            px, py, pz = spots[i]
            pieces.append(flower(px * side, py, pz + 0.8, 4.6 if k % 2 else 5.2, turn, ("badge", "shirt", "light")[(k * side) % 3]))
    return base.cut(*joined(*pieces))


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

lock_body, lock_arc, lock_hole = padlock(y * 0.72, -7)
lock_body, lock_arc = lock_body & (np.abs(z) <= 3), lock_arc & (np.abs(z) <= 1.4)
cord_there = (np.abs(np.sqrt((x / 1.25) ** 2 + (y - 3) ** 2) - 9.5) <= 1) & (np.abs(z + 3) <= 1) & (y > -4)

PACKED = {
    "lock": joined((cord_there, painted("scarf", (np.round(np.arctan2(y - 3, x) * 9) % 3 == 0, "scarfStripe"))),
                   (lock_arc, painted("metal")), (lock_body, painted("gold", (lock_hole & (z >= 2), "tux")))),
    "knit": (wool, wool_tone),
    "medal": (bands | coin, painted("scarf", (bands & (np.abs(ax - 3.4 - (y + 2) * 0.16) <= 0.7), "scarfStripe"), (coin, "gold"), (star, "badge"), (rim_line, "gold"))),
    "bandana": (wrapped, wrapped_tone),
    "chain": (coils | square, painted("gold", (square & (ax <= 2) & (np.abs(y + 1) <= 2), "badge"))),
    "tie": (silk, silk_tone),
    "garland": joined(*pieces),
}
CUTS = {"knit": knit, "medal": medal, "bandana": bandana, "chain": chain, "tie": tie, "garland": garland, "lock": lock}
