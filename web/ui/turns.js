// Four ways of turning a page. The old page is gone before the new one comes, so nothing lies on top of each other.
import { element } from "./dom.js";

export const LEAVE = 190; // ms
export const COME = 400; // ms, all pieces together
const OUT = "ease-in";
const IN = "cubic-bezier(0.2, 0.8, 0.2, 1)";

const TILE = 8; // squares along a side of the pattern that repeats over the page
const SQUARE = 26; // px
const STEPS = 6;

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

export function createTurns() {
  const masks = drawMasks();
  const line = element("div", "", { id: "turn-line", "aria-hidden": "true", hidden: "" });
  document.body.append(line);
  const pages = [document.querySelector("main"), document.querySelector("footer")];
  let running = [];

  function play(node, frames, options) {
    const animation = node.animate(frames, { fill: "both", ...options });
    running.push(animation);
  }
  const both = (frames, options) => pages.forEach((page) => play(page, frames(page), options));
  const pieces = (page) => [...(page.querySelector(":scope > .hero-copy") ?? page).children];

  /** The line runs along the edge between what is seen and what is not. */
  function runLine(page, dir, duration, easing) {
    const { left, width } = page.getBoundingClientRect();
    line.hidden = false;
    line.style.left = `${left}px`;
    line.style.width = `${width}px`;
    const ends = [`0 ${innerHeight}px`, "0 0"];
    play(line, { translate: dir > 0 ? ends : ends.reverse() }, { duration, easing });
  }

  const ways = [
    {
      name: "slide",
      leave: (_, dir) => both(() => ({ opacity: [1, 0], translate: ["0 0", `0 ${dir * -70}px`] }), { duration: LEAVE, easing: OUT }),
      come: (_, dir) => both(() => ({ opacity: [0, 1], translate: [`0 ${dir * 70}px`, "0 0"] }), { duration: COME, easing: IN }),
    },
    {
      name: "wipe",
      leave(page, dir) {
        both((node) => ({ clipPath: [band(node, 0, 1), dir > 0 ? band(node, 0, 0) : band(node, 1, 1)] }), { duration: LEAVE, easing: "linear" });
        runLine(page, dir, LEAVE, "linear");
      },
      come(page, dir) {
        both((node) => ({ clipPath: [dir > 0 ? band(node, 1, 1) : band(node, 0, 0), band(node, 0, 1)] }), { duration: COME, easing: "ease-out" });
        runLine(page, dir, COME, "ease-out");
      },
    },
    {
      name: "pixels",
      leave: () => both(() => dissolve([...masks].reverse(), "transparent"), { duration: LEAVE }),
      come: () => both(() => dissolve([null, ...masks], "none"), { duration: COME }),
    },
    {
      name: "sideways",
      leave: (page, dir) =>
        pieces(page).forEach((piece, i) =>
          play(piece, { opacity: [1, 0], translate: ["0 0", `${dir * -60}px 0`] }, { duration: LEAVE - 60, delay: Math.min(i, 4) * 15, easing: OUT })),
      come: (page, dir) =>
        pieces(page).forEach((piece, i) =>
          play(piece, { opacity: [0, 1], translate: [`${dir * 60}px 0`, "0 0"] }, { duration: COME - 160, delay: Math.min(i, 4) * 40, easing: IN })),
    },
  ];

  /** Frames that jump from picture to picture. `null` is an empty page. */
  function dissolve(pictures, last) {
    const images = pictures.map((picture) => (picture ? `url("${picture.src}")` : "linear-gradient(transparent)"));
    images.push(last === "none" ? "none" : "linear-gradient(transparent)");
    return images.map((maskImage) => ({ maskImage, easing: "step-end" }));
  }

  function stop() {
    running.forEach((animation) => animation.cancel());
    running = [];
    line.hidden = true;
  }

  return {
    /** Every page keeps its own way, so the visitor learns to know it. */
    way: (index) => ways[index % ways.length],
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
