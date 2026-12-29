// Who presses again and again on the page sees the ring of the backdrop take the words with it: they flash in the colour
// of the page as it passes and their letters come loose, see fx/press.js; the cards fill with squares, and their squares
// and the metal shake: the event pw:shake, with its strength from 0 to 1.
import { fill } from "./dither.js";
import { jolt } from "./fx/press.js";
import { still } from "./motion.js";

const QUICK = 900; // ms from one press to the next that still belong together
const ENOUGH = 4; // from this press on
const WILD = 10; // and at this one it shakes as strongly as it can
const LIFE = 1700; // ms, and px: how far the ring of the backdrop runs, see RING_LIFE and FRAGMENT in backdrop.js
const FAR = 640;
const FLASH = 620; // ms a word keeps the colour
const MOST = 40; // elements at once
const WORDS = "h1 > span, h2, h3, p, li, label > span, .mark b, .post, dt, dd, .links a";
const CARDS = "[data-dither], .lanes li, #own-file";

/** When the ring has run this far, in ms. */
const timeTo = (far) => LIFE * (1 - Math.sqrt(1 - far / FAR));
/** From a point to the nearest edge of an element. */
function gap(box, x, y) {
  return Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));
}

export function startWaves() {
  let last = 0;
  let row = 0;
  const running = new WeakSet();

  /** Everything of this kind that the ring will reach, with the time it takes. */
  function* reached(selector, x, y) {
    let count = 0;
    for (const node of document.querySelectorAll(selector)) {
      const box = node.getBoundingClientRect();
      if (!box.width || box.bottom < 0 || box.top > innerHeight) continue;
      const far = gap(box, x, y);
      if (far < FAR * 0.95 && count++ < MOST) yield [node, timeTo(far)];
    }
  }

  function send(x, y, strength) {
    const { hidden } = document;
    if (hidden || document.querySelector("dialog[open]")) return;
    const colour = getComputedStyle(document.documentElement).getPropertyValue("--blue");
    const near = [...reached(WORDS, x, y)].sort((a, b) => a[1] - b[1]);
    jolt(near, x, y, strength);
    for (const [node, delay] of near) {
      if (running.has(node)) continue;
      running.add(node);
      node.animate([{}, { color: colour, offset: 0.3 }, {}], { duration: FLASH, delay, easing: "ease-out" }).finished
        .catch(() => {})
        .then(() => running.delete(node));
    }
    for (const [node, delay] of reached(CARDS, x, y)) {
      setTimeout(() => fill(node), delay);
      if (!node.matches("[data-dither]")) {
        node.animate([{}, { backgroundColor: `color-mix(in srgb, ${colour} 28%, transparent)`, offset: 0.35 }, {}], { duration: FLASH * 1.5, delay });
      }
    }
  }

  addEventListener("pointerdown", ({ clientX, clientY, timeStamp, button, pointerType }) => {
    if (button || pointerType === "touch") return;
    row = timeStamp - last < QUICK ? row + 1 : 1;
    last = timeStamp;
    if (row < ENOUGH || still.matches) return;
    const strength = Math.min((row - ENOUGH + 3) / (WILD - ENOUGH + 3), 1);
    send(clientX, clientY, strength);
    dispatchEvent(new CustomEvent("pw:shake", { detail: strength }));
  }, { passive: true });
}
