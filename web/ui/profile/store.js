import { cleanCard, cleanColour, cleanPlace, cleanPlate, isDay, sameCard } from "./card.js";
import { cleanCountry } from "./countries.js";
import { BACKDROPS, COLOURS, DEEDS, ON_WORDS, SLOTS, asWornNow, isOpen, openScenes, openThings, whole } from "./things.js";

const DAYS = 35; // five weeks of the calendar
export const EVENTS = 30;

const KINDS = ["watch", "change", "accept", "unwatch"];
const LAST_MOMENT = 8.64e15; // of the calendar: a later time cannot be shown
const CARDS = 24; // of others, that are kept
const WATCHED = 50; // contracts taken from a file; each is asked for every round
const ADDRESS = /^C[A-Z2-7]{55}$/;
const HEADING = /^[a-z]{1,20}\.title\d?$/;
const FILE = 1; // the version of the file format
export const KEY = "pixelwarden.profile";
const FIRST_COLOUR = Object.keys(COLOURS)[0];
const BACKDROP = "grid"; // on the first day
const empty = () => ({
  since: null, // the day the warden was set up
  contracts: [],
  notify: false,
  plate: "",
  company: "", // it and the country are only for his card
  country: "",
  outfit: whole(),
  colour: FIRST_COLOUR, // of the light on him
  backdrop: BACKDROP, // behind him and behind the page
  locked: false, // his clothes stay as they are
  outline: true, // the thing in the hand shows where on him it belongs
  own: null, // { outfit, colour }: his usual look
  deeds: Object.fromEntries(DEEDS.map((deed) => [deed, 0])), // what the visitor has done, see things.js
  fresh: [], // names of things that were won and not looked at yet
  days: {}, // day -> [times the contracts were checked, changes seen]
  events: [], // newest first: { time, kind, id }
  words: {}, // key of a heading -> the thing on its end, like "hat.cap"
  cards: [], // of other wardens, see card.js
});

/** Whatever deeds can bring: things to wear and backgrounds. */
const openAll = (deeds) => [...openThings(deeds), ...openScenes(deeds)];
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

/** The clothes and the colour, without what nobody knows or what is not his yet. */
function cleanLook({ outfit: saved, colour }, deeds) {
  const outfit = asWornNow(saved);
  const known = Object.entries(SLOTS).map(([slot, values]) => {
    const value = outfit?.[slot];
    return [slot, values.includes(value) && isOpen(deeds, slot, value) ? value : null];
  });
  return { outfit: Object.fromEntries(known), colour: cleanColour(colour) };
}

/** Saved data can be old or edited by hand, so only known fields and values are kept. */
function clean(saved) {
  const profile = empty();
  if (!saved || typeof saved !== "object") return profile;
  if (isDay(saved.since)) profile.since = saved.since;
  if (Array.isArray(saved.contracts)) {
    profile.contracts = saved.contracts
      .filter((entry) => text(entry?.id) && text(entry?.accepted))
      .map(({ id, accepted, noted, agreed }) => ({
        id,
        accepted,
        now: null,
        noted: text(noted),
        ...(agreed === true && { agreed }), // accepted is the code of a change the visitor has seen here
      }));
  }
  profile.notify = saved.notify === true;
  profile.plate = cleanPlate(saved.plate);
  profile.company = cleanPlace(saved.company);
  profile.country = cleanCountry(saved.country);
  for (const deed of DEEDS) profile.deeds[deed] = count(saved.deeds?.[deed]);
  // Profiles from before the rare things: whoever watches a contract has done that already.
  if (profile.contracts.length) profile.deeds.watched ||= 1;
  Object.assign(profile, cleanLook(saved, profile.deeds));
  if (saved.own && typeof saved.own === "object") profile.own = cleanLook(saved.own, profile.deeds);
  if (BACKDROPS.includes(saved.backdrop) && isOpen(profile.deeds, "backdrop", saved.backdrop)) profile.backdrop = saved.backdrop;
  profile.locked = saved.locked === true;
  profile.outline = saved.outline !== false;
  if (Array.isArray(saved.fresh)) {
    const his = openAll(profile.deeds);
    profile.fresh = [...new Set(saved.fresh)].filter((name) => his.includes(name)); // in the order in which he got them
  }
  if (Array.isArray(saved.cards)) profile.cards = saved.cards.map(cleanCard).filter(Boolean).slice(0, CARDS);
  const own = openThings(profile.deeds).filter((name) => ON_WORDS.includes(name.split(".")[0]));
  for (const [key, name] of Object.entries(saved.words ?? {})) {
    if (HEADING.test(key) && own.includes(name)) profile.words[key] = name;
  }
  for (const [day, entry] of Object.entries(saved.days ?? {})) {
    if (isDay(day) && Array.isArray(entry)) profile.days[day] = [count(entry[0]), count(entry[1])];
  }
  if (Array.isArray(saved.events)) {
    profile.events = saved.events
      .filter((event) => count(event?.time) && event.time <= LAST_MOMENT && KINDS.includes(event.kind) && text(event.id))
      .slice(0, EVENTS)
      .map(({ time, kind, id }) => ({ time, kind, id }));
  }
  return profile;
}

/**
 * The profile of this browser: watched contracts, what happened to them and the look of the warden.
 * "change" tells about the profile, "history" only that the contracts were checked once more,
 * "won" (detail: names) that things or backgrounds have become his.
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
    const seen = new Map(this.data.contracts.map(({ id, now, lost }) => [id, { now, ...(lost && { lost }) }]));
    this.data = this.#load();
    for (const entry of this.data.contracts) Object.assign(entry, seen.get(entry.id));
    this.dispatchEvent(new Event(withoutDays() === before ? "history" : "change"));
  }

  /** False until he was set up here, or used in any other way. */
  get started() {
    const { since, contracts, plate, outfit, colour } = this.data;
    return Boolean(since || contracts.length || plate || colour !== FIRST_COLOUR || Object.values(outfit).some(Boolean));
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
    this.dress({ ...this.data.outfit, [slot]: value });
  }

  /** Nothing happens while his clothes are locked. */
  dress(outfit, colour = this.data.colour) {
    if (!this.data.locked) this.update({ outfit: whole(outfit), colour });
  }

  /** From now on this is his usual look. */
  keepLook() {
    this.update({ own: { outfit: { ...this.data.outfit }, colour: this.data.colour } });
  }

  backToLook() {
    if (this.data.own) this.dress(this.data.own.outfit, this.data.own.colour);
  }

  /** Name, look and headings as on the first day. What was won stays his. */
  resetWarden() {
    this.update({ plate: "", company: "", country: "", outfit: whole(), colour: FIRST_COLOUR, backdrop: BACKDROP, locked: false, outline: true, own: null, words: {} });
  }

  /** name: a thing like "hat.cap", or null to take it off this heading. */
  dressWord(key, name) {
    const { [key]: _, ...words } = this.data.words;
    this.update({ words: name ? { ...words, [key]: name } : words });
  }

  keepCard(card) {
    this.#setCards([card, ...this.#cardsWithout(card)].slice(0, CARDS));
  }

  dropCard(card) {
    this.#setCards(this.#cardsWithout(card));
  }

  #cardsWithout(card) {
    return this.data.cards.filter((other) => !sameCard(other, card));
  }

  /** Not an update(): whoever only keeps the card of a friend has not set up a warden yet. */
  #setCards(cards) {
    this.data.cards = cards;
    this.#save();
  }

  /** The whole profile as the text of a file. */
  toFile() {
    return JSON.stringify({ pixelwarden: FILE, ...this.data }, null, 1);
  }

  /** The profile of a file takes the place of this one. False when it is no such file; then nothing changes. */
  fromFile(content) {
    let saved;
    try {
      saved = JSON.parse(content);
    } catch {
      return false;
    }
    if (saved?.pixelwarden !== FILE) return false;
    const next = clean(saved);
    next.contracts = next.contracts.filter(({ id }) => ADDRESS.test(id)).slice(0, WATCHED);
    next.notify = this.data.notify; // it belongs to this browser, which has to allow it
    this.data = next;
    this.#save();
    return true;
  }

  /** The visitor has done something that may bring a rare thing, see DEEDS. Gives back what it brought. */
  deed(name) {
    const before = openAll(this.data.deeds);
    this.data.deeds[name]++;
    const won = openAll(this.data.deeds).filter((thing) => !before.includes(thing));
    this.data.fresh.push(...won);
    this.#save();
    if (won.length) this.dispatchEvent(new CustomEvent("won", { detail: won }));
    return won;
  }

  lookedAt() {
    if (!this.data.fresh.length) return;
    this.data.fresh = [];
    this.#save();
  }

  isOpen(name) {
    return openThings(this.data.deeds).includes(name);
  }

  isWatched(id) {
    return this.data.contracts.some((entry) => entry.id === id);
  }

  /** accepted: the code to compare with, when that is not the code that runs now. */
  watch(id, wasmHash, accepted = wasmHash) {
    if (this.isWatched(id)) return;
    this.#note("watch", id);
    this.update({
      contracts: [...this.data.contracts, { id, accepted, now: wasmHash, noted: accepted === wasmHash ? "" : wasmHash }],
    });
    this.deed("watched");
  }

  /**
   * The code the payer has approved is known now, and the code that runs there. If the contract is watched
   * already, compare with the approved code from now on, unless the visitor has said about a change here that
   * it was seen. An approval of the running code never ends a warning: only the visitor does, with accept().
   */
  compareWithApproved(id, approved, running) {
    const entry = this.data.contracts.find((candidate) => candidate.id === id);
    if (!entry || entry.agreed || approved === running || entry.accepted === approved) return;
    entry.accepted = approved;
    entry.now = running;
    delete entry.lost;
    this.#compare(entry);
    this.#save();
  }

  unwatch(id) {
    if (!this.isWatched(id)) return;
    this.#note("unwatch", id);
    this.update({ contracts: this.data.contracts.filter((entry) => entry.id !== id) });
  }

  /** Records the code seen now. Returns true when it is news worth an alert. */
  seen(id, wasmHash) {
    const entry = this.data.contracts.find((candidate) => candidate.id === id);
    if (!entry) return false;
    const { lost } = entry;
    delete entry.lost;
    if (entry.now === wasmHash) {
      if (lost) this.dispatchEvent(new Event("change"));
      return false;
    }
    entry.now = wasmHash;
    const news = this.#compare(entry);
    this.#save();
    return news;
  }

  /** True when other code runs there now. The alert comes again after a reload, the history has every change once. */
  #compare(entry) {
    const changed = entry.now !== entry.accepted;
    if (!changed) entry.noted = "";
    else if (entry.noted !== entry.now) {
      entry.noted = entry.now;
      this.#today()[1]++;
      this.#note("change", entry.id);
    }
    return changed;
  }

  /** The network did not say which code runs there now. Known only while the page is open. */
  unread(id) {
    const entry = this.data.contracts.find((candidate) => candidate.id === id);
    if (!entry || entry.lost) return;
    entry.lost = true;
    this.dispatchEvent(new Event("change"));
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
    entry.agreed = true;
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
