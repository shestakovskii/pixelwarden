// Where the page could look in more than one way, all of them are listed here. The first of each is what visitors get.
// With ?studio in the address the others can be tried, see studio.js.
const KEY = "pixelwarden.studio";
const CHOICES = {
  look: ["warden", "phosphor", "blueprint", "print", "arcade", "bank"],
  turn: ["wipe", "gate", "blinds", "stairs", "pixels", "slide", "sideways", "colour"],
  menu: ["glide", "wide", "list"],
  notice: ["picture", "big", "words"],
  wardrobe: ["fitting", "shelves", "grid"],
  money: ["xlm", "notes", "dollar", "coins"],
  lever: ["arm", "slot", "knife", "wall"],
  rows: ["strip", "track", "count"],
  press: ["glitch", "mix", "hop", "blast", "pull"],
  intro: ["scene", "pair", "lanes"],
  rules: ["coins", "meter", "squares"],
  limits: ["guard", "shield", "wall"],
  past: ["shields", "wall"],
  picker: ["fitting", "chips", "rings"],
  shield: ["metal", "lines", "letters", "squares", "none"],
  name: ["line", "tall", "two", "none"],
};
export const inStudio = new URLSearchParams(location.search).has("studio");

/** choices.turn and so on; each is also an attribute of the page, data-turn-style, for the styles. "change" tells about a new one. */
class Choices extends EventTarget {
  constructor() {
    super();
    let saved = {};
    try {
      if (inStudio) saved = JSON.parse(localStorage.getItem(KEY)) ?? {};
    } catch {
      // No storage, or something else in it: the first of each.
    }
    for (const [name, values] of Object.entries(CHOICES)) this.#put(name, values.includes(saved[name]) ? saved[name] : values[0]);
  }

  #put(name, value) {
    this[name] = value;
    document.documentElement.dataset[`${name}Style`] = value;
  }

  choose(name, value) {
    this.#put(name, value);
    try {
      localStorage.setItem(KEY, JSON.stringify(this.all));
    } catch {
      // It lasts until the page is closed.
    }
    this.dispatchEvent(new Event("change"));
  }

  get all() {
    return Object.fromEntries(Object.keys(CHOICES).map((name) => [name, this[name]]));
  }
}

export const choices = new Choices();
