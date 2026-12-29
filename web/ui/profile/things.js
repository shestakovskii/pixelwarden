// Everything the warden can wear, how rare it is and what it takes to get it.
const free = { rarity: "common", often: 6 };
const seldom = { rarity: "uncommon", often: 3 }; // his from the start too, but it drifts by less often
const OFTEN = { rare: 2, epic: 1.5, legendary: 1, secret: 1 };
const won = (rarity) => (deed, need = 1) => ({ rarity, often: OFTEN[rarity], deed, need });
const [rare, epic, legendary, secret] = Object.keys(OFTEN).map(won);

/** From the most common to the rarest. */
export const RARITIES = ["common", "uncommon", ...Object.keys(OFTEN)];

export const THINGS = {
  hat: {
    cap: free, helmet: free, tophat: free, beanie: free, bucket: free, beret: free, santa: free, ears: seldom, cowboy: seldom, chef: seldom, party: seldom,
    headphones: rare("stopped", 3), wreath: rare("signs", 3), orbit: rare("signs", 2), halo: epic("checked", 3), viking: epic("stopped", 10),
    crown: legendary("checked", 10), wizard: secret("secret"),
  },
  glasses: { round: free, visor: free, goggles: free, hearts: free, patch: seldom, pixel: rare("ran"), monocle: rare("watched", 2) },
  nose: { moustache: free, clown: free, plaster: seldom, carrot: rare("signs") },
  earrings: { studs: free, hoops: free, cubes: free, drops: seldom, brackets: seldom, stars: rare("signs"), moons: epic("signs", 2), flower: secret("garden") },
  scarf: { knit: free, bandana: free, tie: free, garland: seldom, lock: seldom, medal: rare("watched"), chain: legendary("ran", 2) },
  suit: { tuxedo: free, space: free, hoodie: free, guard: free, puffer: seldom, code: rare("ran"), cape: epic("stopped", 6), armour: legendary("checked", 6) },
};
export const SLOTS = Object.fromEntries(Object.entries(THINGS).map(([slot, things]) => [slot, Object.keys(things)]));

/**
 * What a visitor can do for a thing. checked: contracts looked up, watched: contracts added to the profile,
 * ran: the story run live, stopped: transfers caught on their way, signs: signs found on the Earth, secret: the secret,
 * garden: the page that no menu leads to.
 */
export const DEEDS = ["checked", "watched", "ran", "stopped", "signs", "secret", "garden"];

/** The colour of the light on him. The first one is the blue of the page. */
export const COLOURS = {
  blue: ["#4c82ff", "#1f4fd8"],
  ice: ["#7fe3ff", "#0a7ea4"],
  mint: ["#5df2b0", "#0b8457"],
  violet: ["#a98bff", "#6a3fd1"],
  rose: ["#ff7eb6", "#c2246b"],
  amber: ["#ffb84d", "#a85f00"],
};

/** Whole looks; the last five have rare things in them. */
export const LOOKS = {
  guard: { hat: "helmet", suit: "guard" },
  night: { hat: "beanie", scarf: "knit" },
  street: { hat: "cap", earrings: "hoops" },
  evening: { hat: "tophat", glasses: "round", suit: "tuxedo" },
  space: { glasses: "visor", suit: "space" },
  coder: { glasses: "round", earrings: "brackets", suit: "code" },
  orbiter: { hat: "orbit", glasses: "visor", suit: "space" },
  legend: { hat: "crown", glasses: "pixel", scarf: "medal" },
  golden: { hat: "crown", scarf: "chain", suit: "armour" },
  wonder: { hat: "wizard", earrings: "stars" },
};

/** What stands behind him and behind the page. */
export const BACKDROPS = ["flowers", "stars", "grid", "plain"];

/** Until 0.0.3 the moustache was among the glasses. */
export const asWornNow = (outfit) =>
  outfit?.glasses === "moustache" ? { ...outfit, glasses: null, nose: "moustache" } : outfit;

/** What a heading of the page can wear. */
export const ON_WORDS = ["hat", "glasses"];

export const whole = (look = {}) => Object.fromEntries(Object.keys(SLOTS).map((slot) => [slot, look[slot] ?? null]));
export const sameLook = (a, b) => Object.keys(SLOTS).every((slot) => (a[slot] ?? null) === (b[slot] ?? null));
/** The name of the whole look these clothes are, or undefined. Nothing on is no look. */
export const lookNamed = (outfit) => Object.keys(LOOKS).find((name) => sameLook(outfit, LOOKS[name]));
/** Its name in the language files: the first of them are offered when he is set up. */
export const keyOfLook = (name) => (["coder", "orbiter", "legend", "golden", "wonder"].includes(name) ? `wardrobe.look.${name}` : `welcome.look.${name}`);
export const nameOf = (slot, value) => `${slot}.${value}`;

/** How often a thing drifts by, compared with the others. */
export function often(name) {
  const [slot, value] = name.split(".");
  return THINGS[slot][value].often;
}

export function rarityOf(name) {
  const [slot, value] = name.split(".");
  return THINGS[slot][value].rarity;
}

/** Is this thing his already, after these deeds? */
export function isOpen(deeds, slot, value) {
  const { deed, need } = THINGS[slot][value];
  return !deed || deeds[deed] >= need;
}
export const openThings = (deeds) =>
  Object.entries(SLOTS).flatMap(([slot, values]) => values.filter((value) => isOpen(deeds, slot, value)).map((value) => nameOf(slot, value)));
