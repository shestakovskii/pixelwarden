// Ways of turning a page. The old page is gone before the new one comes, so nothing lies on top of each other.
import { choices } from "./choices.js";
import { element } from "./dom.js";
import { COME, LEAVE } from "./motion.js";

const OUT = "ease-in";
const IN = "cubic-bezier(0.2, 0.8, 0.2, 1)";

const TILE = 8; // squares along a side of the pattern that repeats over the page
const SQUARE = 26; // px
const STEPS = 6;
const SLAT = 64; // px, of the blinds
const STAIR = 48; // px, height of one step of the stairs
const STAIRS = 10; // pictures of them

/** Each colour of the warden has its way, when that is chosen. */
const OF_COLOUR = { blue: "wipe", ice: "blinds", mint: "pixels", violet: "gate", rose: "slide", amber: "stairs", teal: "sideways", lime: "pixels", indigo: "gate", silver: "blinds" };

/** One picture per step: more and more of its squares are filled, always in the same random order. */
function drawMasks() {
  const order = Array.from({ length: TILE * TILE }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = TILE * SQUARE;
  const context = canvas.getContext("2d");
  const masks = [];
  for (let step = 1; step < STEPS; step++) {
    const until = Math.round((order.length * step) / STEPS);
    for (const square of order.slice(0, until)) {
      context.fillRect((square % TILE) * SQUARE, Math.floor(square / TILE) * SQUARE, SQUARE, SQUARE);
    }
    const picture = new Image();
    picture.src = canvas.toDataURL();
    masks.push(picture); // kept, so that the browser has it ready when the page turns
  }
  return masks;
}

/** The part of a page between two heights of the window (0 is its top, 1 its bottom) as a clip-path. */
function band(node, from, to) {
  const box = node.getBoundingClientRect();
  return `inset(${from * innerHeight - box.top}px -40px ${box.bottom - to * innerHeight}px -40px)`;
}

const EMPTY = "linear-gradient(transparent)";

/** Slats that open to the side: `share` of each is seen. */
const slats = (share) => (share >= 1 ? "none" : share <= 0 ? EMPTY : `repeating-linear-gradient(90deg, #000 0 ${share * SLAT}px, transparent ${share * SLAT}px ${SLAT}px)`);

/** Everything to the left of a flight of stairs that runs down through the window. */
function stairs(node, share) {
  const box = node.getBoundingClientRect();
  const rows = Math.ceil(innerHeight / STAIR);
  const points = [`-40px ${-box.top}px`];
  for (let row = 0; row < rows; row++) {
    const right = -40 + (box.width + 80 + rows * STAIR) * share - row * STAIR;
    points.push(`${right}px ${row * STAIR - box.top}px`, `${right}px ${(row + 1) * STAIR - box.top}px`);
  }
  points.push(`-40px ${rows * STAIR - box.top}px`);
  return `polygon(${points.join(", ")})`;
}

export function createTurns() {
  const masks = drawMasks();
  const lines = [0, 1].map(() => element("div", "", { class: "turn-line", "aria-hidden": "true", hidden: "" }));
  document.body.append(...lines);
  const pages = [document.querySelector("main"), document.querySelector("footer")];
  let running = [];

  function play(node, frames, options) {
    const animation = node.animate(frames, { fill: "both", ...options });
    running.push(animation);
  }
  const both = (frames, options) => pages.forEach((page) => play(page, frames(page), options));
  const pieces = (page) => [...(page.querySelector(":scope > .hero-copy") ?? page).children];
  /** Frames that jump from one to the next. */
  const jumps = (count, name, picture) =>
    Array.from({ length: count + 1 }, (_, i) => ({ [name]: picture(i / count), easing: "step-end" }));

  /** A line runs along the edge between what is seen and what is not. from, to: heights of the window. */
  function runLine(line, page, from, to, duration, easing) {
    const { left, width } = page.getBoundingClientRect();
    line.hidden = false;
    line.style.left = `${left}px`;
    line.style.width = `${width}px`;
    play(line, { translate: [`0 ${from * innerHeight}px`, `0 ${to * innerHeight}px`] }, { duration, easing });
  }

  /** Frames that jump from picture to picture. `null` is an empty page. */
  function dissolve(pictures, last) {
    const images = pictures.map((picture) => (picture ? `url("${picture.src}")` : EMPTY));
    images.push(last);
    return images.map((maskImage) => ({ maskImage, easing: "step-end" }));
  }

  const ways = {
    slide: {
      leave: (_, dir) => both(() => ({ opacity: [1, 0], translate: ["0 0", `0 ${dir * -70}px`] }), { duration: LEAVE, easing: OUT }),
      come: (_, dir) => both(() => ({ opacity: [0, 1], translate: [`0 ${dir * 70}px`, "0 0"] }), { duration: COME, easing: IN }),
    },
    wipe: {
      leave(page, dir) {
        both((node) => ({ clipPath: [band(node, 0, 1), dir > 0 ? band(node, 0, 0) : band(node, 1, 1)] }), { duration: LEAVE, easing: "linear" });
        runLine(lines[0], page, ...(dir > 0 ? [1, 0] : [0, 1]), LEAVE, "linear");
      },
      come(page, dir) {
        both((node) => ({ clipPath: [dir > 0 ? band(node, 1, 1) : band(node, 0, 0), band(node, 0, 1)] }), { duration: COME, easing: "ease-out" });
        runLine(lines[0], page, ...(dir > 0 ? [1, 0] : [0, 1]), COME, "ease-out");
      },
    },
    gate: {
      leave(page) {
        both((node) => ({ clipPath: [band(node, 0, 1), band(node, 0.5, 0.5)] }), { duration: LEAVE, easing: OUT });
        lines.forEach((line, i) => runLine(line, page, i, 0.5, LEAVE, OUT));
      },
      come(page) {
        both((node) => ({ clipPath: [band(node, 0.5, 0.5), band(node, 0, 1)] }), { duration: COME, easing: IN });
        lines.forEach((line, i) => runLine(line, page, 0.5, i, COME, IN));
      },
    },
    blinds: {
      leave: () => both(() => jumps(5, "maskImage", (share) => slats(1 - share)), { duration: LEAVE }),
      come: () => both(() => jumps(8, "maskImage", slats), { duration: COME }),
    },
    stairs: {
      leave: () => both((node) => jumps(STAIRS / 2, "clipPath", (share) => stairs(node, 1 - share)), { duration: LEAVE }),
      come: () => both((node) => jumps(STAIRS, "clipPath", (share) => stairs(node, share)), { duration: COME }),
    },
    pixels: {
      leave: () => both(() => dissolve([...masks].reverse(), EMPTY), { duration: LEAVE }),
      come: () => both(() => dissolve([null, ...masks], "none"), { duration: COME }),
    },
    sideways: {
      leave: (page, dir) =>
        pieces(page).forEach((piece, i) =>
          play(piece, { opacity: [1, 0], translate: ["0 0", `${dir * -60}px 0`] }, { duration: LEAVE - 60, delay: Math.min(i, 4) * 15, easing: OUT })),
      come: (page, dir) =>
        pieces(page).forEach((piece, i) =>
          play(piece, { opacity: [0, 1], translate: [`${dir * 60}px 0`, "0 0"] }, { duration: COME - 160, delay: Math.min(i, 4) * 40, easing: IN })),
    },
  };

  function stop() {
    running.forEach((animation) => animation.cancel());
    running = [];
    for (const line of lines) line.hidden = true;
  }

  return {
    /** The way of now. */
    way: () => ways[choices.turn] ?? ways[OF_COLOUR[document.documentElement.dataset.colour]] ?? ways.wipe,
    leave(way, page, dir) {
      stop();
      way.leave(page, dir);
    },
    come(way, page, dir) {
      stop();
      way.come(page, dir);
    },
    stop,
  };
}
