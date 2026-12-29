// Who presses again and again on the page sees the ring of the backdrop take everything with it, each thing when the ring
// gets there: the letters come loose and flash in the colour of the page and the buttons jump a little, see fx/press.js;
// the cards fill with squares, and their squares and the metal shake: the event pw:shake, with its strength from 0 to 1.
import { fill } from "./dither.js";
import { FLASH, jolt } from "./fx/press.js";
import { still } from "./motion.js";
import { ringOfNow, timeTo } from "./presses.js";

const CARDS = "[data-dither], .lanes li, #own-file";

/** From a point to the nearest edge of a box. */
function gap(box, x, y) {
  return Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));
}

function send({ x, y, reach, strength }) {
  const colour = getComputedStyle(document.documentElement).getPropertyValue("--blue");
  const cards = [...document.querySelectorAll(CARDS)]
    .map((node) => ({ node, box: node.getBoundingClientRect() }))
    .filter(({ box }) => box.width && box.bottom > 0 && box.top < innerHeight);
  jolt({ x, y, strength, colour, delayAt: (left, top) => timeTo(Math.hypot(left - x, top - y), reach) });
  for (const { node, box } of cards) {
    const delay = timeTo(gap(box, x, y), reach);
    if (delay === Infinity) continue;
    setTimeout(() => fill(node), delay);
    if (!node.matches("[data-dither]")) {
      node.animate([{}, { backgroundColor: `color-mix(in srgb, ${colour} 28%, transparent)`, offset: 0.35 }, {}], { duration: FLASH * 1.5, delay });
    }
  }
}

export function startWaves() {
  addEventListener("pointerdown", ({ button }) => {
    const ring = ringOfNow();
    if (button || !ring?.strength || still.matches) return;
    if (!document.hidden && !document.querySelector("dialog[open]")) send(ring);
    dispatchEvent(new CustomEvent("pw:shake", { detail: ring.strength }));
  }, { passive: true });
}
