"""Builds the clothes of the PixelWarden (original artwork, made only of simple shapes).

python tools/warden/build.py   (needs numpy; with the word "necks" only what goes around the neck is made anew,
with "faces" only the glasses, the noses and the earrings)

base.py has the grid and the body they are cut to fit, hats.py, faces.py, necks.py and suits.py the things.
What goes around the neck is made once more for every suit ("over"), so that it lies on it.
Every thing is made twice on one grid (x right, y up, z to the viewer): as it is worn, and as it lies folded, bent or
rolled up while nobody wears it. Only the visible cubes are written to web/ui/warden/model.json. Five bytes per cube,
all first bytes, then all second ones and so on (that packs better):
x+64, y+64, z+64, tone + 32 * openness (0 to 7, 7 = nothing around it), and the direction the surface faces: an
octahedral map with 4 bits per axis.
"""
import base64
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from importlib import import_module
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from base import LOWEST, T, TONES, WARDEN, grow, head, neck, shift, soften, torso, x, y, z

OUT = WARDEN / "model.json"
person = head | neck | torso
nothing = np.zeros_like(head)
KINDS = {"hat": ("hats", "HATS"), "glasses": ("faces", "GLASSES"), "nose": ("faces", "NOSES"), "earrings": ("faces", "EARRINGS"), "suit": ("suits", "SUITS")}


def written(rows):
    rows = rows.astype(np.uint8)
    return {"count": len(rows), "data": base64.b64encode(rows.T.tobytes()).decode()}


def pack(solid, tone, around=person, inside=head, thin=False, turns=False):
    filled = solid | inside
    buried = np.ones_like(solid)
    for step in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)):
        buried &= shift(filled, *step)
    openness = np.clip((1 - soften(solid | around, 3)) / 0.62, 0, 1)
    slope = -np.stack(np.gradient(soften(solid if thin else filled, 2)))
    slope /= np.maximum(np.linalg.norm(slope, axis=0), 1e-6)
    keep = solid & ~buried & (y > LOWEST + 1)
    if not (thin or turns):
        keep &= slope[2] > -0.7  # on him the back is never turned to the viewer; in the wardrobe a thing turns
    n = slope[:, keep]
    n = n / np.maximum(np.abs(n).sum(axis=0), 1e-6)
    u, v = n[0], n[1]
    fold_u = (1 - np.abs(v)) * np.where(u < 0, -1, 1)
    fold_v = (1 - np.abs(u)) * np.where(v < 0, -1, 1)
    u, v = np.where(n[2] < 0, fold_u, u), np.where(n[2] < 0, fold_v, v)
    facing = np.round((u + 1) * 7.5) * 16 + np.round((v + 1) * 7.5)
    return np.stack(
        [x[keep] + 64, y[keep] + 64, z[keep] + 64,
         tone[keep] + 32 * np.round(openness[keep] * 7), facing],
        axis=1,
    )


def floor_rows():
    """The dark floor inside a hat. On his head it is hidden; in a picture nobody looks into an empty shell."""
    floor = import_module("hats").HAT_FLOOR
    count = int(floor.sum())
    down = 7 * 16 + 0  # the octahedral map of (0, -1, 0)
    return np.stack([x[floor] + 64, y[floor] + 64, z[floor] + 64,
                     np.full(count, T["tux"] + 32), np.full(count, down)], axis=1)


def middle(piece):
    """A folded thing in the middle of the grid."""
    solid, tone = piece
    spots = np.argwhere(solid)
    steps = [int(round(size - 1 - low - high)) // 2 for size, low, high in zip((85, 141, 57), spots.min(0), spots.max(0))]
    return tuple(np.roll(part, steps, (0, 1, 2)) for part in (solid, tone))


def worn_rows(slot, thing):
    solid, tone = thing["worn"]
    if slot == "hat":
        rows = pack(solid & ~head, tone, inside=nothing if thing.get("open") else head, turns=True)
        return rows if thing.get("open") else np.concatenate([rows, floor_rows()])
    if slot in ("glasses", "nose", "earrings"):
        return pack(solid & ~head, tone, thin=True)
    return pack(solid & ~neck & ~head, tone, inside=neck, turns=True)


def build(slot):
    """Everything of one kind; each kind is made by a process of its own."""
    module = import_module(KINDS[slot][0])
    parts, packed, over = {}, {}, {}
    for name, thing in getattr(module, KINDS[slot][1]).items():
        solid, tone = middle(thing["packed"])
        parts[f"{slot}.{name}"] = written(worn_rows(slot, thing))
        packed[f"{slot}.{name}"] = written(pack(solid, tone, around=nothing, inside=nothing))
    if slot == "suit":
        for name, trim in module.TRIMS.items():
            solid, tone = trim["worn"]
            parts[f"trim.{name}"] = written(pack(solid & ~neck, tone, inside=neck | module.SUITS[name]["worn"][0], turns=True))
    return parts, packed, over


def around_neck(suit):
    """Everything that goes around the neck, cut to fit one suit, or him without any."""
    module = import_module("necks")
    parts, packed = {}, {}
    for name, cut in module.CUTS.items():
        base = module.Base(suit, name)
        solid, tone = cut(base)
        beneath = base.solid | base.over
        rows = pack(solid & ~head, tone, around=person | beneath, inside=beneath, thin=name not in ("knit", "bandana"), turns=not suit)
        parts[f"scarf.{name}"] = written(rows)
        if not suit:
            folded, folded_tone = middle(module.PACKED[name])
            packed[f"scarf.{name}"] = written(pack(folded, folded_tone, around=nothing, inside=nothing))
    return (parts, packed, {}) if not suit else ({}, {}, {f"{name}@{suit}": part for name, part in parts.items()})


def made(job):
    return build(job[1]) if job[0] == "kind" else around_neck(job[1])


if __name__ == "__main__":
    suits = import_module("suits")
    parts, packed, over = {}, {}, {}
    jobs = [("neck", suit) for suit in (None, *suits.SUITS)]
    only = sys.argv[1:]
    if only:  # the rest stays as it was made
        kept = json.loads(OUT.read_text(encoding="utf-8"))
        parts, packed, over = kept["parts"], kept["packed"], kept["over"]
    if only == ["faces"]:
        jobs = [("kind", slot) for slot in ("glasses", "nose", "earrings")]
    elif only != ["necks"]:
        jobs = [("kind", slot) for slot in KINDS] + jobs
    with ProcessPoolExecutor(max(1, min((os.cpu_count() or 2) // 2, 6))) as pool:
        for some_parts, some_packed, some_over in pool.map(made, jobs):
            parts |= some_parts
            packed |= some_packed
            over |= some_over
    covered = {suit: trim["covered_by"] for suit, trim in suits.TRIMS.items()}
    text = json.dumps({"tones": TONES, "parts": parts, "packed": packed, "over": over, "covered": covered}, separators=(",", ":"))
    OUT.write_text(text + "\n", encoding="utf-8", newline="\n")
    for name, part in parts.items():
        print(f"{name:20}{part['count']:6}{packed.get(name, {}).get('count', 0):6}")
    print("cubes", sum(part["count"] for kind in (parts, packed, over) for part in kind.values()), "bytes", len(text))
