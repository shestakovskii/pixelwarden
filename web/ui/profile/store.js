export const PLATE_LIMIT = 16;
export const SLOTS = {
  hat: ["cap", "tophat", "beanie"],
  glasses: ["round", "visor"],
  earrings: ["studs", "hoops"],
  scarf: ["knit"],
  suit: ["tuxedo", "space"],
};
export const DAYS = 35; // five weeks of the calendar
export const EVENTS = 30;

const KINDS = ["watch", "change", "accept", "unwatch"];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const KEY = "pixelwarden.profile";
const noOutfit = () => Object.fromEntries(Object.keys(SLOTS).map((slot) => [slot, null]));
const empty = () => ({
  since: null, // the day the warden was set up
  contracts: [],
  notify: false,
  plate: "",
  outfit: noOutfit(),
  days: {}, // day -> [times the contracts were checked, changes seen]
  events: [], // newest first: { time, kind, id }
});

const text = (value) => (typeof value === "string" ? value : "");
const count = (value) => (Number.isSafeInteger(value) && value > 0 ? value : 0);

/** The visitor's own calendar day, not the one in Greenwich. */
export function dayOf(date) {
  const two = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** The last days, oldest first, whatever the clock changes did. */
export function lastDays(today, amount = DAYS) {
  return Array.from({ length: amount }, (_, i) =>
    new Date(today.getFullYear(), today.getMonth(), today.getDate() - (amount - 1 - i)),
  );
}

/** Saved data can be old or edited by hand, so only known fields and values are kept. */
function clean(saved) {
  const profile = empty();
  if (!saved || typeof saved !== "object") return profile;
  if (DAY.test(saved.since)) profile.since = saved.since;
  if (Array.isArray(saved.contracts)) {
    profile.contracts = saved.contracts
      .filter((entry) => text(entry?.id) && text(entry?.accepted))
      .map(({ id, accepted, noted }) => ({ id, accepted, now: null, noted: text(noted) }));
  }
  profile.notify = saved.notify === true;
  profile.plate = [...text(saved.plate)].slice(0, PLATE_LIMIT).join("");
  for (const [slot, values] of Object.entries(SLOTS)) {
    if (values.includes(saved.outfit?.[slot])) profile.outfit[slot] = saved.outfit[slot];
  }
  for (const [day, entry] of Object.entries(saved.days ?? {})) {
    if (DAY.test(day) && Array.isArray(entry)) profile.days[day] = [count(entry[0]), count(entry[1])];
  }
  if (Array.isArray(saved.events)) {
    profile.events = saved.events
      .filter((event) => count(event?.time) && KINDS.includes(event.kind) && text(event.id))
      .slice(0, EVENTS)
      .map(({ time, kind, id }) => ({ time, kind, id }));
  }
  return profile;
}

/**
 * The profile of this browser: watched contracts, what happened to them and the look of the warden.
 * "change" tells about the profile, "history" only that the contracts were checked once more.
 */
export class ProfileStore extends EventTarget {
  #storage;
  #now;

  constructor(storage, now = () => new Date()) {
    super();
    this.#storage = storage;
    this.#now = now;
    this.data = this.#load();
  }

  /** Another tab saved the profile. Without this, the next save here would undo what was done there. */
  reload() {
    const withoutDays = () => JSON.stringify({ ...this.data, days: null });
    const before = withoutDays();
    const seen = new Map(this.data.contracts.map(({ id, now }) => [id, now]));
    this.data = this.#load();
    for (const entry of this.data.contracts) entry.now = seen.get(entry.id) ?? null;
    this.dispatchEvent(new Event(withoutDays() === before ? "history" : "change"));
  }

  /** False until he was set up here, or used in any other way. */
  get started() {
    const { since, contracts, plate, outfit } = this.data;
    return Boolean(since || contracts.length || plate || Object.values(outfit).some(Boolean));
  }

  start() {
    if (!this.started) this.update({});
  }

  /** The first thing done in the profile is the day he was set up. */
  update(changes) {
    if (!this.started) this.data.since = dayOf(this.#now());
    Object.assign(this.data, changes);
    this.#save();
  }

  wear(slot, value) {
    this.update({ outfit: { ...this.data.outfit, [slot]: value } });
  }

  resetWarden() {
    this.update({ plate: "", outfit: noOutfit() });
  }

  isWatched(id) {
    return this.data.contracts.some((entry) => entry.id === id);
  }

  watch(id, wasmHash) {
    if (this.isWatched(id)) return;
    this.#note("watch", id);
    this.update({
      contracts: [...this.data.contracts, { id, accepted: wasmHash, now: wasmHash, noted: "" }],
    });
  }

  unwatch(id) {
    if (!this.isWatched(id)) return;
    this.#note("unwatch", id);
    this.update({ contracts: this.data.contracts.filter((entry) => entry.id !== id) });
  }

  /** Records the code seen now. Returns true when it is news worth an alert. */
  seen(id, wasmHash) {
    const entry = this.data.contracts.find((candidate) => candidate.id === id);
    if (!entry || entry.now === wasmHash) return false;
    entry.now = wasmHash;
    const news = wasmHash !== entry.accepted;
    // The alert comes again after the page was opened anew, the history has every change once.
    if (!news) entry.noted = "";
    else if (entry.noted !== wasmHash) {
      entry.noted = wasmHash;
      this.#today()[1]++;
      this.#note("change", id);
    }
    this.#save();
    return news;
  }

  /** One more round over the watched contracts is done. */
  checked() {
    this.#today()[0]++;
    this.#save("history");
  }

  accept(id) {
    const entry = this.data.contracts.find((candidate) => candidate.id === id);
    if (!entry?.now || entry.now === entry.accepted) return;
    entry.accepted = entry.now;
    this.#note("accept", id);
    this.#save();
  }

  #load() {
    try {
      return clean(JSON.parse(this.#storage?.getItem(KEY) ?? "null"));
    } catch {
      return empty(); // unreadable data
    }
  }

  #today() {
    const known = lastDays(this.#now()).map(dayOf);
    for (const day of Object.keys(this.data.days)) if (!known.includes(day)) delete this.data.days[day];
    return (this.data.days[known.at(-1)] ??= [0, 0]);
  }

  #note(kind, id) {
    this.data.events = [{ time: this.#now().getTime(), kind, id }, ...this.data.events].slice(0, EVENTS);
  }

  #save(name = "change") {
    try {
      this.#storage?.setItem(KEY, JSON.stringify(this.data));
    } catch {
      // Private mode or a full disk: the profile still works until the page is closed.
    }
    this.dispatchEvent(new Event(name));
  }
}
