// What a press on the page does. There are several ways, and each of them moves the squares under the hand, the letters
// of the texts around it and the warden in its own manner.
import { still } from "../motion.js";
import { choices } from "../choices.js";
import { sign } from "../letters.js";
import { rowsBefore } from "../presses.js";

const WAYS = ["hop", "blast", "pull", "glitch"];
const MOST = 420; // letters that are loose at once, the nearest ones; farther away whole words move
const AT_ONCE = 3; // movements of one part that may add up
export const FLASH = 620; // ms a word keeps the colour
const SPACE = /([^\S\u00a0\u202f]+)/; // where a line may break: all the spaces but the two that hold words together
const JOINER = "\u2060"; // no line breaks here: next to a box of its own it could, next to a letter it could not

/** The way of the presses that come now. */
export const wayOfPress = () => (choices.press === "mix" ? WAYS[rowsBefore() % WAYS.length] : choices.press);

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

const PLACES = ".top, [data-mood]"; // what a visitor can see at one time
// Not to be taken apart: it has its letters already, or it is no text.
const LEFT = "svg, script, style, template, select, textarea, .sr-only, [data-text], pw-text";
const BUTTONS = "button, .metal";

const loose = new Map(); // the box with the words -> the text that belongs there
const moving = new WeakMap(); // part -> how many movements it has now
const flashing = new WeakSet();
const disguised = new WeakSet();
let timer = 0;
let until = 0;

const seen = (box) => box.width && box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth;
const middle = (box) => [box.x + box.width / 2, box.y + box.height / 2];

/** The words of a text and where they are. A word that goes over two lines, as a long hash or an address does, is one for each line. */
function wordsOf(text) {
  const range = document.createRange();
  const rect = (from, to) => {
    range.setStart(text, from);
    range.setEnd(text, to);
    return range.getBoundingClientRect();
  };
  const words = [];
  let at = 0;
  for (const word of text.data.split(SPACE)) {
    const [from, end] = [at, (at += word.length)];
    if (!word.trim()) continue;
    const box = rect(from, end);
    if (range.getClientRects().length < 2) {
      words.push({ from, end, box });
      continue;
    }
    let start = from;
    for (let i = from + 1; i <= end; i++) {
      if (i < end && Math.abs(rect(i, i + 1).top - rect(i - 1, i).top) < 2) continue;
      words.push({ from: start, end: i, box: rect(start, i) });
      start = i;
    }
  }
  return words;
}

/** Every text in sight. */
function textsInSight() {
  const texts = [];
  const range = document.createRange();
  for (const place of document.querySelectorAll(PLACES)) {
    if (!seen(place.getBoundingClientRect())) continue;
    const walker = document.createTreeWalker(place, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode;
      const parent = text.parentElement;
      if (!text.data.trim() || parent.closest(LEFT)) continue;
      range.selectNodeContents(text);
      if (!seen(range.getBoundingClientRect()) || !parent.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      texts.push({ text, words: wordsOf(text) });
    }
  }
  return texts;
}

/** How wide the letters of a word are where they stand. The pixel font sets some pairs closer, so it is up to the start of the next. */
function widthsOf(text, { from, end, box }) {
  const range = document.createRange();
  const starts = [];
  for (let i = from; i < end; i++) {
    range.setStart(text, i);
    range.setEnd(text, i + 1);
    starts.push(range.getBoundingClientRect().left);
  }
  return starts.map((start, i) => (starts[i + 1] ?? box.right) - start);
}

/** Puts every word of a text into a box, and every letter of the near ones. The boxes have names of their own: no rule for a span meets them. */
function loosen({ text, words }) {
  const box = document.createElement("pw-text");
  let at = 0;
  if (/^\S/.test(text.data) && text.previousSibling) box.append(JOINER);
  for (const word of words) {
    if (word.from > at) box.append(text.data.slice(at, word.from));
    at = word.end;
    word.node = document.createElement("pw-word");
    const letters = text.data.slice(word.from, word.end);
    if (word.apart) {
      let i = 0;
      for (const letter of letters) {
        const part = document.createElement("pw-letter");
        part.textContent = letter;
        part.style.width = `${word.widths[i]}px`;
        i += letter.length;
        word.node.append(part);
      }
    } else word.node.textContent = letters;
    box.append(word.node);
  }
  box.append(text.data.slice(at));
  if (/\S$/.test(text.data) && text.nextSibling) box.append(JOINER);
  text.replaceWith(box);
  loose.set(box, text);
  return box;
}
function restore(box) {
  box.replaceWith(loose.get(box));
  loose.delete(box);
}
/** The texts are as they were before. Whatever was written anew meanwhile stays. */
function settle() {
  clearTimeout(timer);
  for (const box of [...loose.keys()]) restore(box);
}
still.addEventListener("change", settle);

/**
 * A text must not take more or less room than before. If one does all the same, as a heading may whose lines are balanced,
 * it stays in one piece. Gives back what is around those.
 */
function keepStill(taken) {
  const moved = taken.filter(({ words }) => words.some(({ node, box }) => {
    const [[x, y], [oldX, oldY]] = [middle(node.getBoundingClientRect()), middle(box)];
    return Math.abs(x - oldX) > 1.5 || Math.abs(y - oldY) > 2.5;
  }));
  return moved.map(({ box }) => {
    const { parentElement } = box;
    restore(box);
    return parentElement;
  });
}

/** Shows other signs for a moment, in the room of the right ones. */
function disguise(part, width, delay) {
  const { textContent: right, style: { width: own } } = part;
  disguised.add(part);
  part.style.width = `${width}px`;
  for (let i = 0; i < 3; i++) setTimeout(() => (part.textContent = Array.from(right, sign).join("")), delay + i * 130);
  setTimeout(() => {
    part.textContent = right;
    part.style.width = own;
    disguised.delete(part);
  }, delay + 430);
}

/**
 * A ring from x, y takes with it what is in sight. strength: from 0 to 1.
 * delayAt(x, y): ms until the ring is at a point, Infinity if it does not get there.
 */
export function jolt({ x, y, strength, colour, delayAt }) {
  const way = wayOfPress();
  // First every place is read, then the texts are taken apart, then everything is read once more and moves.
  const texts = textsInSight();
  const allWords = texts.flatMap((item) => item.words);
  for (const word of allWords) word.far = Math.hypot(...middle(word.box).map((v, i) => v - [x, y][i]));
  let count = document.querySelectorAll("pw-letter").length;
  for (const word of allWords.sort((a, b) => a.far - b.far)) {
    count += word.end - word.from;
    if (count > MOST) break;
    word.apart = true;
  }
  for (const { text, words } of texts) {
    for (const word of words) if (word.apart) word.widths = widthsOf(text, word);
  }
  const before = [...loose.keys()].filter((box) => box.isConnected);
  const taken = texts.map((item) => Object.assign(item, { box: loosen(item) }));
  const whole = new Set(keepStill(taken));

  const boxes = [...before, ...taken.map(({ box }) => box).filter((box) => loose.has(box))];
  const all = boxes.flatMap((box) => [...box.children]);
  const buttons = [...document.querySelectorAll(BUTTONS)].filter((button) => !button.matches(":hover")); // not away from under the hand
  const parts = [
    ...all.flatMap((word) => (word.childElementCount ? [...word.children] : [word])).map((node) => ({ node, share: 1, own: true })),
    ...[...document.querySelectorAll("[data-text] i")].map((node) => ({ node, share: 1 })),
    ...[...whole].map((node) => ({ node, share: 0.6 })),
    ...buttons.map((node) => ({ node, share: 0.25 })),
  ];
  for (const part of parts) part.box = part.node.getBoundingClientRect();
  const flashes = all.map((node) => ({ node, box: node.getBoundingClientRect() }));

  for (const { node, share, own, box } of parts) {
    if (!seen(box)) continue;
    const [left, top] = middle(box);
    const delay = delayAt(left, top);
    // Quick presses add up instead of tearing a letter back to its place.
    const running = moving.get(node) ?? 0;
    if (delay === Infinity || running === AT_ONCE) continue;
    const [dx, dy] = [x - left, y - top];
    const force = (strength * share) / (1 + (Math.hypot(dx, dy) / 260) ** 2);
    moving.set(node, running + 1);
    node.animate(MOVES[way](dx, dy, force), { duration: LASTS[way], delay, composite: "add" })
      .onfinish = () => moving.set(node, moving.get(node) - 1);
    if (own && way === "glitch" && !disguised.has(node) && Math.random() < 0.3 + force) disguise(node, box.width, delay);
    until = Math.max(until, performance.now() + delay + LASTS[way]);
  }
  for (const { node, box } of flashes) {
    const delay = delayAt(...middle(box));
    if (delay === Infinity || flashing.has(node)) continue;
    flashing.add(node);
    node.animate([{}, { color: colour, offset: 0.3 }, {}], { duration: FLASH, delay, easing: "ease-out" })
      .onfinish = () => flashing.delete(node);
  }
  clearTimeout(timer);
  timer = setTimeout(settle, until - performance.now() + 30);
}
