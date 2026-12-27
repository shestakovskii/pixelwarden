export const PLATE_LIMIT = 16;
export const SLOTS = {
  hat: ["cap", "tophat", "beanie"],
  glasses: ["round", "visor"],
  earrings: ["studs", "hoops"],
  scarf: ["knit"],
  suit: ["tuxedo", "space"],
};

const KEY = "pixelwarden.profile";
const noOutfit = () => Object.fromEntries(Object.keys(SLOTS).map((slot) => [slot, null]));
const empty = () => ({
  contracts: [],
  notify: false,
  plate: "",
  color: null,
  outfit: noOutfit(),
  secret: false,
});

const text = (value) => (typeof value === "string" ? value : "");

/** Saved data can be old or edited by hand, so only known fields and values are kept. */
function clean(saved) {
  const profile = empty();
  if (!saved || typeof saved !== "object") return profile;
  if (Array.isArray(saved.contracts)) {
    profile.contracts = saved.contracts
      .filter((entry) => text(entry?.id) && text(entry?.accepted))
      .map(({ id, accepted }) => ({ id, accepted, now: null }));
  }
  profile.notify = saved.notify === true;
  profile.secret = saved.secret === true;
  profile.plate = [...text(saved.plate)].slice(0, PLATE_LIMIT).join("");
  profile.color = /^#[0-9a-f]{6}$/i.test(saved.color) ? saved.color : null;
  for (const [slot, values] of Object.entries(SLOTS)) {
    if (values.includes(saved.outfit?.[slot])) profile.outfit[slot] = saved.outfit[slot];
  }
  return profile;
}

/** The profile of this browser: watched contracts and the look of the warden. */
export class ProfileStore extends EventTarget {
  #storage;

  constructor(storage) {
    super();
    this.#storage = storage;
    let saved = null;
    try {
      saved = JSON.parse(storage?.getItem(KEY) ?? "null");
    } catch {
      // Unreadable data: start with an empty profile.
    }
    this.data = clean(saved);
  }

  update(changes) {
    Object.assign(this.data, changes);
    this.#save();
  }

  wear(slot, value) {
    this.update({ outfit: { ...this.data.outfit, [slot]: value } });
  }

  resetWarden() {
    this.update({ plate: "", color: null, outfit: noOutfit() });
  }

  isWatched(id) {
    return this.data.contracts.some((entry) => entry.id === id);
  }

  watch(id, wasmHash) {
    if (this.isWatched(id)) return;
    this.update({
      contracts: [...this.data.contracts, { id, accepted: wasmHash, now: wasmHash }],
    });
  }

  unwatch(id) {
    this.update({ contracts: this.data.contracts.filter((entry) => entry.id !== id) });
  }

  /** Records the code seen now. Returns true when it is news worth an alert. */
  seen(id, wasmHash) {
    const entry = this.data.contracts.find((candidate) => candidate.id === id);
    if (!entry || entry.now === wasmHash) return false;
    entry.now = wasmHash;
    this.#save();
    return wasmHash !== entry.accepted;
  }

  accept(id) {
    const entry = this.data.contracts.find((candidate) => candidate.id === id);
    if (!entry?.now) return;
    entry.accepted = entry.now;
    this.#save();
  }

  #save() {
    try {
      this.#storage?.setItem(KEY, JSON.stringify(this.data));
    } catch {
      // Private mode or a full disk: the profile still works until the page is closed.
    }
    this.dispatchEvent(new Event("change"));
  }
}
