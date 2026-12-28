// Everything the warden can wear, how rare it is and what it takes to get it.
const free = { rarity: "common" };
const rare = (deed, need = 1) => ({ rarity: "rare", deed, need });

export const THINGS = {
  hat: {
    cap: free, tophat: free, beanie: free,
    headphones: rare("stopped", 3), crown: rare("checked", 3), wizard: { ...rare("secret"), rarity: "secret" },
  },
  glasses: { round: free, visor: free, pixel: rare("ran") },
  earrings: { studs: free, hoops: free, stars: rare("signs") },
  scarf: { knit: free, medal: rare("watched") },
  suit: { tuxedo: free, space: free },
};
export const SLOTS = Object.fromEntries(Object.entries(THINGS).map(([slot, things]) => [slot, Object.keys(things)]));

/**
 * What a visitor can do for a thing. checked: contracts looked up, watched: contracts added to the profile,
 * ran: the story run live, stopped: transfers caught on their way, signs: signs found on the Earth, secret: the secret.
 */
export const DEEDS = ["checked", "watched", "ran", "stopped", "signs", "secret"];

/** The colour of the light on him. The first one is the blue of the page. */
export const COLOURS = {
  blue: null,
  ice: ["#7fe3ff", "#0a7ea4"],
  mint: ["#5df2b0", "#0b8457"],
  violet: ["#a98bff", "#6a3fd1"],
  rose: ["#ff7eb6", "#c2246b"],
  amber: ["#ffb84d", "#a85f00"],
};

/** Whole looks; the last two are made of rare things. */
export const LOOKS = {
  night: { hat: "beanie", scarf: "knit" },
  street: { hat: "cap", earrings: "hoops" },
  evening: { hat: "tophat", glasses: "round", suit: "tuxedo" },
  space: { glasses: "visor", suit: "space" },
  legend: { hat: "crown", glasses: "pixel", scarf: "medal" },
  wonder: { hat: "wizard", earrings: "stars" },
};

/** What a heading of the page can wear. */
export const ON_WORDS = ["hat", "glasses"];

export const whole = (look = {}) => Object.fromEntries(Object.keys(SLOTS).map((slot) => [slot, look[slot] ?? null]));
export const sameLook = (a, b) => Object.keys(SLOTS).every((slot) => (a[slot] ?? null) === (b[slot] ?? null));
export const nameOf = (slot, value) => `${slot}.${value}`;

/** Is this thing his already, after these deeds? */
export function isOpen(deeds, slot, value) {
  const { deed, need } = THINGS[slot][value];
  return !deed || deeds[deed] >= need;
}
export const openThings = (deeds) =>
  Object.entries(SLOTS).flatMap(([slot, values]) => values.filter((value) => isOpen(deeds, slot, value)).map((value) => nameOf(slot, value)));
