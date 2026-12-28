// A gradient made of squares behind a card: every [data-dither] element gets one.
import { still } from "./motion.js";

const SQUARE = 6; // CSS pixels
const FRAME = 1000 / 8;
// Ordered dithering (Bayer, 4 by 4): which squares light up first.
const ORDER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((value) => (value + 0.5) / 16);

const cards = new Map(); // element -> { canvas, seen, phase }
let timer = 0;
let clock = 5;

function draw({ canvas, phase }, color) {
  const { width, height } = canvas;
  if (!width || !height) return;
  const context = canvas.getContext("2d");
  context.clearRect(0, 0, width, height);
  context.fillStyle = color;
  const [x0, y0] = [width * (0.86 + 0.1 * Math.sin(clock * 0.35 + phase)), height * (0.9 + 0.2 * Math.cos(clock * 0.27 + phase))];
  const reach = Math.max(width * 0.62, height * 0.9);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const light = 0.85 - Math.hypot(x - x0, (y - y0) * 1.3) / reach;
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
  timer = setTimeout(() => {
    clock += FRAME / 1000;
    paint();
    run();
  }, FRAME);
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
  cards.set(node, { canvas, seen: false, phase: cards.size * 1.7 });
  sizes.observe(node);
  views.observe(node);
}

export function startDither() {
  document.querySelectorAll("[data-dither]").forEach(addDither);
  addEventListener("pw:theme", () => paint());
  document.addEventListener("visibilitychange", run);
  still.addEventListener("change", run);
}
