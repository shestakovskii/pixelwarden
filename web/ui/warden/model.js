// Reads model.json (made by tools/warden/build.py): every piece of clothing is a list of cubes, once as it is worn
// and once as it lies folded, bent or rolled up while nobody wears it.
import { THINGS } from "../profile/things.js";

const BYTES = 5;
export const RING = 1;
export const UNDER_RING = 2;
export const SLOTS = ["hat", "glasses", "nose", "earrings", "scarf", "suit"];
/** These turn with the head; the rest stays with the shoulders. */
export const ON_HEAD = new Set(["hat", "glasses", "nose", "earrings"]);

/** Gold is only on the rarest things. On the others it takes his light, and where that would not be seen, his colour. */
const ON_WHITE = ["hat.wreath", "hat.viking", "scarf.garland"];
function insteadOfGold(name) {
  const rarity = THINGS[name.split(".")[0]]?.[name.split(".")[1]]?.rarity;
  if (["legendary", "secret"].includes(rarity)) return "gold";
  return ON_WHITE.includes(name) ? "badge" : "light";
}

function unpack({ count, data }) {
  const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
  const cubes = [];
  for (let i = 0; i < count; i++) {
    const [x, y, z, look, facing] = Array.from({ length: BYTES }, (_, k) => bytes[i + k * count]);
    cubes.push({
      x: x - 64,
      y: y - 64,
      z: z - 64,
      tone: look & 31,
      open: (look >> 5) / 7,
      normal: direction((facing >> 4) / 7.5 - 1, (facing & 15) / 7.5 - 1),
      ring: 0,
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
  const gold = json.tones.indexOf("gold");
  const unpackAll = (list) => Object.fromEntries(Object.entries(list).map(([name, part]) => {
    const tone = json.tones.indexOf(insteadOfGold(name));
    return [name, unpack(part).map((cube) => (cube.tone === gold ? { ...cube, tone } : cube))];
  }));
  const { spaceRing, ...parts } = unpackAll(json.parts);
  // The collar ring belongs to the space suit, but a scarf takes its place.
  const place = ({ x, y, z }) => `${x}:${y}:${z}`;
  const taken = new Set(spaceRing.map(place));
  parts["suit.space"] = [
    ...parts["suit.space"].map((cube) => ({ ...cube, ring: taken.has(place(cube)) ? UNDER_RING : 0 })),
    ...spaceRing.map((cube) => ({ ...cube, ring: RING })),
  ];
  return { tones: json.tones, parts, packed: unpackAll(json.packed) };
}
