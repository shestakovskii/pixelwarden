// A gradient made of squares behind a card: every [data-dither] element gets one.
import { inWindow } from "./dom.js";
import { still } from "./motion.js";

const SQUARE = 6; // CSS pixels
const FRAME = 1000 / 8;
const QUICK = 1000 / 24; // while they shake
const FADE = 0.88; // what is left of the shaking from one of these to the next
const THROW = 5; // squares, as far as the strongest one throws them
// Ordered dithering (Bayer, 4 by 4): which squares light up first.
const ORDER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((value) => (value + 0.5) / 16);

const PULSE = 1.4; // seconds the squares need to fill a card and to go back
const cards = new Map(); // element -> { canvas, seen, phase, pulse } pulse: when it was filled, on the clock
let timer = 0;
const CALM = 5; // the second of its own time that is seen while nothing moves
let clock = CALM;
let shake = 0; // how strongly, from 0 to 1

function draw({ canvas, phase, pulse }, color) {
  const { width, height } = canvas;
  if (!width || !height) return;
  const context = canvas.getContext("2d");
  context.clearRect(0, 0, width, height);
  context.fillStyle = color;
  const [x0, y0] = [width * (0.86 + 0.1 * Math.sin(clock * 0.35 + phase)), height * (0.9 + 0.2 * Math.cos(clock * 0.27 + phase))];
  const full = clock - pulse < PULSE ? Math.sin((Math.PI * Math.max(clock - pulse, 0)) / PULSE) : 0;
  const reach = Math.max(width * 0.62, height * 0.9);
  for (let y = 0; y < height; y++) {
    const aside = shake && (Math.random() - 0.5) * 2 * THROW * shake; // every row by itself
    for (let x = 0; x < width; x++) {
      const light = 0.85 - Math.hypot(x - x0 + aside, (y - y0) * 1.3) / reach + full * 0.9 + shake * 0.12;
      if (light > ORDER[(y % 4) * 4 + (x % 4)]) context.fillRect(x, y, 1, 1);
    }
  }
}

function paint(only = null) {
  const color = getComputedStyle(document.documentElement).getPropertyValue("--blue").trim();
  for (const card of cards.values()) if (only ? card === only : card.seen) draw(card, color);
}

function run() {
  clearTimeout(timer);
  if (still.matches || document.hidden || ![...cards.values()].some(({ seen }) => seen)) return;
  const wait = shake ? QUICK : FRAME;
  timer = setTimeout(() => {
    clock += wait / 1000;
    shake = shake < 0.03 ? 0 : shake * FADE;
    paint();
    run();
  }, wait);
}

const sizes = new ResizeObserver((entries) => {
  for (const { target } of entries) {
    const card = cards.get(target);
    card.canvas.width = Math.ceil(target.clientWidth / SQUARE);
    card.canvas.height = Math.ceil(target.clientHeight / SQUARE);
    paint(card);
  }
});
const views = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) cards.get(target).seen = isIntersecting;
  paint();
  run();
});

export function addDither(node) {
  const canvas = document.createElement("canvas");
  canvas.className = "dither";
  canvas.setAttribute("aria-hidden", "true");
  node.prepend(canvas);
  cards.set(node, { canvas, seen: false, phase: cards.size * 1.7, pulse: -PULSE });
  sizes.observe(node);
  views.observe(node);
}

/** A wave has come to this card: its squares spread over it and go back. */
export function fill(node) {
  const card = cards.get(node);
  if (card) card.pulse = clock;
}

export function startDither() {
  document.querySelectorAll("[data-dither]").forEach(addDither);
  addEventListener("pw:page", () => {
    for (const [node, card] of cards) card.seen = inWindow(node);
    paint();
    run();
  });
  addEventListener("pw:theme", () => paint());
  addEventListener("pw:shake", ({ detail }) => {
    shake = Math.max(shake, detail);
    run();
  });
  document.addEventListener("visibilitychange", run);
  still.addEventListener("change", () => {
    if (still.matches) {
      clock = CALM;
      shake = 0;
      for (const card of cards.values()) card.pulse = -PULSE;
      paint();
    }
    run();
  });
}
