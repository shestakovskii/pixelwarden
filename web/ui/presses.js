// Presses that come quickly one after another belong together. The first ones send a small ring through the backdrop;
// who goes on sends rings over the whole window, and everything moves when the ring gets there, see wave.js.
const ROW = 600; // ms from one press to the next that still belong together
const ENOUGH = 5; // from this press on
const WILD = 12; // and at this one it shakes as strongly as it can
const SMALL = 640; // px that the ring of a single press runs
const APART = 230; // ms between two large rings: each one can be told from the next

export const RING_LIFE = 1.7; // seconds
/** The share of its way that a ring has behind it after this share of its life; the same line is in backdrop.js. */
const lifeAt = (way) => 1 - Math.sqrt(1 - way);
/** The share of its way that a ring has behind it after so many ms; 1: it is over. */
export const wayAfter = (ms) => (ms < RING_LIFE * 1000 ? 1 - (1 - Math.max(ms, 0) / (RING_LIFE * 1000)) ** 2 : 1);
/** ms until a ring that runs `reach` px is this far. Infinity: it never gets there. */
export const timeTo = (far, reach) => (far < reach ? RING_LIFE * 1000 * lifeAt(far / reach) : Infinity);

let last = 0;
let row = 0;
let large = 0; // when the last large ring began
const now = { turn: -1, ring: null };

addEventListener("pointerdown", ({ clientX: x, clientY: y, button, pointerType, timeStamp }) => {
  if (button) return;
  row = timeStamp - last < ROW ? row + 1 : 1;
  last = timeStamp;
  if (row === 1) now.turn++;
  now.ring = { x, y, reach: SMALL, strength: 0 };
  if (row < ENOUGH || pointerType === "touch") return;
  if (timeStamp - large < APART) {
    now.ring = null;
    return;
  }
  large = timeStamp;
  // Its light fades on the way, so it ends a little behind the corner that is farthest away.
  const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) * 1.08;
  now.ring = { x, y, reach, strength: Math.min((row - ENOUGH + 3) / (WILD - ENOUGH + 3), 1) };
}, { capture: true, passive: true });

/** The ring of the press that is being handled: { x, y, reach, strength }, strength 0 for a small one. null: it sends none. */
export const ringOfNow = () => now.ring;
/** How many rows of presses there were before this one. */
export const rowsBefore = () => Math.max(now.turn, 0);
