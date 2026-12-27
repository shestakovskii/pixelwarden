// Reads model.json (made by tools/warden/build.py) and puts the chosen parts together.
const BYTES = 5;
export const SLOTS = ["hat", "glasses", "earrings", "scarf", "suit"];

function unpack({ count, data }) {
  const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
  const cubes = [];
  for (let i = 0; i < count; i++) {
    const [x, y, z, look, facing] = bytes.subarray(i * BYTES, i * BYTES + BYTES);
    cubes.push({
      x: x - 64,
      y: y - 64,
      z: z - 64,
      tone: look & 31,
      open: (look >> 5) / 7,
      normal: direction((facing >> 4) / 7.5 - 1, (facing & 15) / 7.5 - 1),
    });
  }
  return cubes;
}

// Octahedral map back to a unit vector.
function direction(u, v) {
  const z = 1 - Math.abs(u) - Math.abs(v);
  const fold = Math.max(-z, 0);
  const x = u + (u >= 0 ? -fold : fold);
  const y = v + (v >= 0 ? -fold : fold);
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
}

export async function loadModel() {
  const { default: json } = await import("./model.json");
  const parts = Object.fromEntries(
    Object.entries(json.parts).map(([name, part]) => [name, unpack(part)]),
  );
  return { tones: json.tones, parts };
}

/** Cubes for an outfit. follow: 0 stays with the shoulders, 1 turns with the head. */
export function assemble({ tones, parts }, outfit) {
  const pick = (slot) => (outfit[slot] ? parts[`${slot}.${outfit[slot]}`] : undefined);
  const neck = ({ y }) => Math.min(Math.max((y + 28) / 12, 0), 1);
  const taken = new Set();
  const cubes = [];
  // Earlier parts win when two parts want the same cell. The neck has its own cells:
  // the head slides over it, so it must stay whole.
  const add = (list, follow, kind = 0) => {
    for (const cube of list ?? []) {
      const key = `${kind}:${follow === neck}:${cube.x}:${cube.y}:${cube.z}`;
      if (taken.has(key)) continue;
      taken.add(key);
      cubes.push({ ...cube, kind, follow: typeof follow === "number" ? follow : follow(cube) });
    }
  };

  add(pick("glasses"), 1);
  add(pick("earrings"), 1);
  add(pick("hat") ?? parts.hairTop, 1);
  add(parts.hairSide, 1);
  add(parts.head, 1);
  add(pick("scarf"), 0);
  if (outfit.suit === "space" && !outfit.scarf) add(parts.spaceRing, 0); // a scarf takes its place
  add(pick("suit") ?? parts.uniform, 0);
  add(parts.body, neck);

  const visor = outfit.glasses === "visor";
  const white = tones.indexOf("eye");
  const lit = tones.indexOf("light");
  for (const cube of parts.eyes) {
    if (cube.tone === white) {
      if (!visor) add([cube], 1, 1);
    } else {
      // Behind a visor the eyes are two lights on the glass.
      add([visor ? { ...cube, z: 19.6, tone: lit } : cube], 1, 2);
    }
  }
  return cubes;
}
