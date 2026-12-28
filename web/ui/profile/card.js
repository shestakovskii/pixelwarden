// The card of a warden: what a link can carry. Everything is in the part of the address after #, which no server gets.
import { BACKDROPS, COLOURS, SLOTS, asWornNow } from "./things.js";

export const PLATE_LIMIT = 16;
const MOST = 999; // contracts on a card
const FIRST_COLOUR = Object.keys(COLOURS)[0];

/** A real day as YYYY-MM-DD: anything else could not be shown as a date. */
export const isDay = (value) =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00`));

/** Without signs that cannot be seen or that turn the text around them. */
export const cleanPlate = (value) =>
  typeof value === "string" ? [...value.replace(/\p{C}/gu, "").trim()].slice(0, PLATE_LIMIT).join("") : "";

export const cleanColour = (colour) => (Object.hasOwn(COLOURS, colour) ? colour : FIRST_COLOUR);

/** Whatever came from outside as a card, or null. Rare things are fine here: it is not his wardrobe. */
export function cleanCard(raw) {
  if (!raw || typeof raw !== "object") return null;
  const worn = asWornNow(raw.outfit);
  const outfit = Object.entries(SLOTS).map(([slot, values]) => [slot, values.includes(worn?.[slot]) ? worn[slot] : null]);
  return {
    plate: cleanPlate(raw.plate),
    since: isDay(raw.since) ? raw.since : null,
    outfit: Object.fromEntries(outfit),
    colour: cleanColour(raw.colour),
    backdrop: BACKDROPS.includes(raw.backdrop) ? raw.backdrop : BACKDROPS[0],
    watches: Number.isSafeInteger(raw.watches) ? Math.min(Math.max(raw.watches, 0), MOST) : 0,
  };
}

export const cardOf = ({ contracts, ...profile }) => cleanCard({ ...profile, watches: contracts.length });
export const sameCard = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** card as the end of a link: #card=1&name=Ana&hat=cap&... */
export function writeCard({ plate, since, outfit, colour, backdrop, watches }) {
  const parts = { card: 1, name: plate, since, ...outfit, colour: colour === FIRST_COLOUR ? null : colour, backdrop: backdrop === BACKDROPS[0] ? null : backdrop, watches };
  return `#${new URLSearchParams(Object.entries(parts).filter(([, value]) => value))}`;
}

/** The card in the end of a link, or null when there is none. */
export function readCard(hash) {
  const parts = new URLSearchParams(hash.slice(1));
  if (parts.get("card") !== "1") return null;
  const { name, since, colour, backdrop, watches, ...outfit } = Object.fromEntries(parts);
  return cleanCard({ plate: name, since, colour, backdrop, outfit, watches: Number(watches ?? 0) });
}
