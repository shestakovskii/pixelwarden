// What a press on the page does. There are several ways, and each of them moves the squares under the hand, the letters
// of the texts around it and the warden in its own manner.
import { still } from "../motion.js";
import { choices } from "../choices.js";
import { sign } from "../letters.js";

const WAYS = ["hop", "blast", "pull", "glitch"];
const ROW = 900; // ms from one press to the next that still belong together
const MOST = 400; // letters that are loose at once, the nearest ones
const AT_ONCE = 3; // movements of one letter that may add up
const WORD = /(\s+|(?<=[-/]))/; // where a line may break

let last = 0;
let turn = -1;
addEventListener("pointerdown", ({ button, timeStamp }) => {
  if (button) return;
  if (timeStamp - last > ROW) turn = (turn + 1) % WAYS.length; // every new row of presses is another one
  last = timeStamp;
}, { capture: true, passive: true });

/** The way of the presses that come now. */
export const wayOfPress = () => (choices.press === "mix" ? WAYS[Math.max(turn, 0)] : choices.press);

const around = (size) => (Math.random() - 0.5) * 2 * size;
/** How a letter moves: x and y lead from it to the hand, force is from 0 to 1. The frames begin and end where it was. */
const MOVES = {
  hop: (x, y, force) => {
    const high = 8 + 26 * force * (0.6 + Math.random() * 0.4);
    const tilt = around(24) * force;
    return [
      { transform: "none", easing: "cubic-bezier(0.1, 0.7, 0.4, 1)" },
      { transform: `translate(${around(4)}px, ${-high}px) rotate(${tilt}deg)`, offset: 0.35, easing: "cubic-bezier(0.6, 0, 0.9, 0.4)" },
      { transform: "none", offset: 0.68, easing: "ease-out" },
      { transform: `translateY(${-high * 0.2}px)`, offset: 0.84, easing: "ease-in" },
      { transform: "none" },
    ];
  },
  blast: (x, y, force) => {
    const far = Math.hypot(x, y) || 1;
    const reach = 14 + 80 * force;
    return [
      { transform: "none", easing: "cubic-bezier(0.05, 0.8, 0.3, 1)" },
      { transform: `translate(${(-x / far) * reach + around(10)}px, ${(-y / far) * reach + around(10)}px) rotate(${around(90) * force}deg)`, offset: 0.3, easing: "cubic-bezier(0.5, 0, 0.3, 1)" },
      { transform: `translate(${(x / far) * reach * 0.08}px, ${(y / far) * reach * 0.08}px)`, offset: 0.8 },
      { transform: "none" },
    ];
  },
  pull: (x, y, force) => {
    const share = 0.12 + 0.5 * force;
    // Not straight to the hand: it turns around it a little.
    const [toX, toY] = [(x - y * 0.35) * share, (y + x * 0.35) * share];
    return [
      { transform: "none", easing: "cubic-bezier(0.5, 0, 0.6, 1)" },
      { transform: `translate(${toX}px, ${toY}px) rotate(${50 * force}deg) scale(${1 - 0.4 * force})`, offset: 0.5, easing: "cubic-bezier(0.3, 0, 0.2, 1)" },
      { transform: `translate(${-toX * 0.06}px, ${-toY * 0.06}px)`, offset: 0.85 },
      { transform: "none" },
    ];
  },
  glitch: (x, y, force) => {
    const frame = () => ({ transform: `translate(${Math.round(around(3 + 9 * force))}px, ${Math.round(around(2 + 4 * force))}px)`, easing: "steps(1)" });
    return [{ transform: "none", easing: "steps(1)" }, frame(), frame(), frame(), frame(), frame(), { transform: "none" }];
  },
};
const LASTS = { hop: 760, blast: 900, pull: 880, glitch: 620 }; // ms

const loose = new Map(); // the box with the letters -> the text that belongs there
const moving = new WeakMap(); // letter -> how many movements it has now
let timer = 0;
let until = 0;

/** Puts every letter of a text into a box of its own. Words stay whole, so the lines break where they did. */
function loosen(text) {
  const box = document.createElement("span");
  box.className = "loose";
  for (const word of text.data.split(WORD)) {
    if (!word.trim()) {
      box.append(word);
      continue;
    }
    const whole = document.createElement("span");
    for (const letter of word) {
      const part = document.createElement("i");
      part.textContent = letter;
      whole.append(part);
    }
    box.append(whole);
  }
  text.replaceWith(box);
  loose.set(box, text);
}
/** The texts are as they were before. Whatever was written anew meanwhile stays. */
function settle() {
  clearTimeout(timer);
  for (const [box, text] of loose) box.replaceWith(text);
  loose.clear();
}
still.addEventListener("change", settle);

function textsIn(node) {
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  const found = [];
  while (walker.nextNode()) {
    const text = walker.currentNode;
    if (text.data.trim() && !text.parentElement.closest(".loose, .sr-only, [data-text], [aria-live], button, .metal")) found.push(text);
  }
  return found;
}

/** Shows other signs for a moment, in the room of the right letter. */
function disguise(part, width, delay) {
  const { textContent: right } = part;
  part.style.width = `${width}px`;
  for (let i = 0; i < 3; i++) setTimeout(() => (part.textContent = sign()), delay + i * 130);
  setTimeout(() => (part.textContent = right), delay + 430);
}

/** near: [element, ms until it is reached], the nearest first. strength: from 0 to 1. */
export function jolt(near, x, y, strength) {
  const way = wayOfPress();
  let count = loose.size && [...loose.keys()].reduce((sum, box) => sum + box.textContent.length, 0);
  for (const [node] of near) {
    for (const text of textsIn(node)) {
      if (count + text.length > MOST) continue;
      count += text.length;
      loosen(text);
    }
  }
  // First every place is read, then everything moves: one layout for all of them.
  const parts = near.flatMap(([node, delay]) => [...node.querySelectorAll(".loose i")].map((part) => ({ part, delay, box: part.getBoundingClientRect() })));
  const seen = new Set();
  for (const { part, delay, box } of parts) {
    if (seen.has(part)) continue; // a text in a text
    seen.add(part);
    const [dx, dy] = [x - box.x - box.width / 2, y - box.y - box.height / 2];
    const force = strength / (1 + (Math.hypot(dx, dy) / 260) ** 2);
    const wait = way === "hop" ? delay : delay * 0.3; // a hop goes with the ring, the others are faster
    // Quick presses add up instead of tearing a letter back to its place.
    const running = moving.get(part) ?? 0;
    if (running === AT_ONCE) continue;
    moving.set(part, running + 1);
    part.animate(MOVES[way](dx, dy, force), { duration: LASTS[way], delay: wait, composite: "add" })
      .onfinish = () => moving.set(part, moving.get(part) - 1);
    if (way === "glitch" && !part.style.width && Math.random() < 0.3 + force) disguise(part, box.width, wait);
    until = Math.max(until, performance.now() + wait + LASTS[way]);
  }
  clearTimeout(timer);
  timer = setTimeout(settle, until - performance.now() + 30);
}
