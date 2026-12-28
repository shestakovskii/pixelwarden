// The card of a warden: what a link can carry. Everything is in the part of the address after #, which no server gets.
import { cleanCountry } from "./countries.js";
import { BACKDROPS, COLOURS, SLOTS, asWornNow, openThings } from "./things.js";

export const PLATE_LIMIT = 16;
export const PLACE_LIMIT = 24; // of the company
const MOST = 999; // contracts on a card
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
  };
}

export const cardOf = ({ contracts, ...profile }) =>
  cleanCard({ ...profile, watches: contracts.length, checks: Math.min(profile.deeds.checked, MOST), found: openThings(profile.deeds).length });
export const sameCard = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** card as the end of a link: #card=1&name=Ana&hat=cap&... */
export function writeCard({ plate, outfit, colour, backdrop, ...rest }) {
  const parts = { card: 1, name: plate, ...rest, ...outfit, colour: colour === FIRST_COLOUR ? null : colour, backdrop: backdrop === BACKDROPS[0] ? null : backdrop };
  return `#${new URLSearchParams(Object.entries(parts).filter(([, value]) => value))}`;
}

/** The card in the end of a link, or null when there is none. */
export function readCard(hash) {
  const parts = new URLSearchParams(hash.slice(1));
  if (parts.get("card") !== "1") return null;
  const { name, since, company, country, colour, backdrop, watches, checks, found, ...outfit } = Object.fromEntries(parts);
  const [watched, checked, his] = [watches, checks, found].map((value) => Number(value ?? 0));
  return cleanCard({ plate: name, since, company, country, colour, backdrop, outfit, watches: watched, checks: checked, found: his });
}
