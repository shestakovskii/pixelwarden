// The card of a warden: what a link can carry. Everything is in the part of the address after #, which no server gets.
import { cleanCountry } from "./countries.js";
import { BACKDROPS, COLOURS, SLOTS, asWornNow, openThings } from "./things.js";

export const PLATE_LIMIT = 16;
export const PLACE_LIMIT = 24; // of the company
const MOST = 999; // contracts on a card
const MOST_SENT = 9999; // transactions
const ALL = Object.values(SLOTS).flat().length;
const FIRST_COLOUR = Object.keys(COLOURS)[0];

/** A real day as YYYY-MM-DD: anything else could not be shown as a date. */
export const isDay = (value) =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00`));

/** The first day counts too. 0 when nobody knows it or it is still to come. */
export function daysOnDuty(since, now = new Date()) {
  if (!since) return 0;
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(Math.round((today - Date.parse(since)) / 86_400_000) + 1, 0);
}

/** Without signs that cannot be seen or that turn the text around them. */
const cleanWords = (value, limit) =>
  typeof value === "string" ? [...value.replace(/\p{C}/gu, "").trim()].slice(0, limit).join("").trim() : "";
export const cleanPlate = (value) => cleanWords(value, PLATE_LIMIT);
export const cleanPlace = (value) => cleanWords(value, PLACE_LIMIT);
const countTo = (most, value) => (Number.isSafeInteger(value) ? Math.min(Math.max(value, 0), most) : 0);

export const cleanColour = (colour) => (Object.hasOwn(COLOURS, colour) ? colour : FIRST_COLOUR);

/** Whatever came from outside as a card, or null. Rare things are fine here: it is not his wardrobe. */
export function cleanCard(raw) {
  if (!raw || typeof raw !== "object") return null;
  const worn = asWornNow(raw.outfit);
  const outfit = Object.entries(SLOTS).map(([slot, values]) => [slot, values.includes(worn?.[slot]) ? worn[slot] : null]);
  return {
    plate: cleanPlate(raw.plate),
    company: cleanPlace(raw.company),
    country: cleanCountry(raw.country),
    since: isDay(raw.since) ? raw.since : null,
    outfit: Object.fromEntries(outfit),
    colour: cleanColour(raw.colour),
    backdrop: BACKDROPS.includes(raw.backdrop) ? raw.backdrop : BACKDROPS[0],
    watches: countTo(MOST, raw.watches),
    checks: countTo(MOST, raw.checks),
    found: countTo(ALL, raw.found),
    sent: countTo(MOST_SENT, raw.sent),
  };
}

export const cardOf = ({ contracts, ...profile }) =>
  cleanCard({ ...profile, watches: contracts.length, checks: profile.deeds.checked, found: openThings(profile.deeds).length, sent: profile.deeds.sent });
export const sameCard = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** card as the end of a link: #card=1&name=Ana&hat=cap&... */
export function writeCard({ plate, outfit, colour, backdrop, ...rest }) {
  const parts = { card: 1, name: plate, ...rest, ...outfit, colour: colour === FIRST_COLOUR ? null : colour, backdrop: backdrop === BACKDROPS[0] ? null : backdrop };
  return `#${new URLSearchParams(Object.entries(parts).filter(([, value]) => value))}`;
}

// --- The short link of the QR code: the fewer signs, the larger its squares ---
const SHORT = "#."; // no part of the page has such a name
const FIRST_DAY = Date.UTC(2026, 0, 1);
const DAY = 86_400_000;
const LAST_DAY = 0xffff;
/** What a card can have, by number. New ones go to the end of the lists in things.js: old codes are printed already. */
const LISTS = [...Object.values(SLOTS), Object.keys(COLOURS), BACKDROPS];

/** The same card as #.EgAA..., for a code that a phone reads. */
export function packCard({ plate, company, country, since, outfit, colour, backdrop, watches, checks, found, sent }) {
  const day = since ? (Date.parse(since) - FIRST_DAY) / DAY + 1 : 0;
  const bytes = [...Object.values(outfit), colour, backdrop].map((value, i) => LISTS[i].indexOf(value) + 1);
  const number = (value) => {
    for (; value > 127; value >>= 7) bytes.push((value & 127) | 128);
    bytes.push(value);
  };
  const words = (text) => {
    const signs = new TextEncoder().encode(text);
    bytes.push(signs.length, ...signs);
  };
  for (const value of [day > 0 && day <= LAST_DAY ? day : 0, watches, checks, found, sent]) number(value);
  words(plate);
  if (company || country) words(country);
  if (company) words(company);
  return SHORT + btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function unpackCard(text) {
  let signs;
  try {
    signs = Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (sign) => sign.charCodeAt(0));
  } catch {
    return null;
  }
  if (signs.length < LISTS.length + 6) return null; // the end of it is missing
  let at = LISTS.length;
  const number = () => {
    let value = 0;
    for (let shift = 0; shift < 21; shift += 7) {
      const byte = signs[at++];
      value |= (byte & 127) << shift;
      if (!(byte & 128)) break;
    }
    return value;
  };
  const words = () => {
    const from = at + 1;
    at = from + (signs[at] ?? 0);
    return new TextDecoder().decode(signs.subarray(from, at));
  };
  const named = LISTS.map((list, i) => list[signs[i] - 1] ?? null);
  const slots = Object.keys(SLOTS);
  const [day, watches, checks, found, sent] = Array.from({ length: 5 }, number);
  return cleanCard({
    outfit: Object.fromEntries(slots.map((slot, i) => [slot, named[i]])), colour: named[slots.length], backdrop: named[slots.length + 1],
    since: day ? new Date(FIRST_DAY + (day - 1) * DAY).toISOString().slice(0, 10) : null,
    watches, checks, found, sent, plate: words(), country: words(), company: words(),
  });
}

/** The card in the end of a link, or null when there is none. */
export function readCard(hash) {
  if (hash.startsWith(SHORT)) return unpackCard(hash.slice(SHORT.length));
  const parts = new URLSearchParams(hash.slice(1));
  if (parts.get("card") !== "1") return null;
  const { name, since, company, country, colour, backdrop, watches, checks, found, sent, ...outfit } = Object.fromEntries(parts);
  const [watched, checked, his, paid] = [watches, checks, found, sent].map((value) => Number(value ?? 0));
  return cleanCard({ plate: name, since, company, country, colour, backdrop, outfit, watches: watched, checks: checked, found: his, sent: paid });
}
