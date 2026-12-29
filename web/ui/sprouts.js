// Whoever goes on where the page ends sees a row of small flowers come out of the ground: a hint that there is more.
import { dice } from "./warden/figure.js";
import { createPace, still } from "./motion.js";

const SQUARE = 4; // px
const APART = 26; // px between two flowers, about
const GROWS = 420; // ms from one push to the next height
const HIGH = 14; // squares, the tallest

/** Returns grow(share): how far they are, from 0, nothing at all, to 1. */
export function createSprouts(canvas) {
  const context = canvas.getContext("2d");
  const pace = createPace();
  let now = 0;

  function draw(share) {
    const { clientWidth, clientHeight } = canvas;
    const [wide, high] = [clientWidth, clientHeight].map((size) => Math.max(Math.round(size / SQUARE), 1));
    if (canvas.width !== wide || canvas.height !== high) Object.assign(canvas, { width: wide, height: high });
    context.clearRect(0, 0, wide, high);
    if (!share) return;
    const style = getComputedStyle(document.documentElement);
    const [blue, ink, soft] = ["--blue", "--ink", "--soft"].map((name) => style.getPropertyValue(name));
    const roll = dice(8);
    const box = (colour, x, y, width = 1, height = 1) => {
      context.fillStyle = colour;
      context.fillRect(x, y, width, height);
    };
    for (let i = 0; i < clientWidth / APART; i++) {
      const x = Math.round((i + 0.2 + roll() * 0.6) * (APART / SQUARE));
      const tall = Math.round((0.45 + roll() * 0.55) * HIGH * share);
      const [side, late, petals] = [roll() < 0.5 ? -1 : 1, roll() * 0.3, roll() < 0.5 ? blue : ink];
      if (!tall) continue;
      box(soft, x, high - tall, 1, tall);
      if (tall > 4) box(soft, x + side, high - Math.round(tall / 2));
      if (share < 0.45 + late) {
        box(blue, x, high - tall - 1); // a bud
        continue;
      }
      const top = high - tall - 1;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) box(petals, x + dx, top + dy);
      box(petals === blue ? ink : blue, x, top);
    }
  }

  return function grow(share) {
    const from = now;
    const start = performance.now();
    const step = (time) => {
      const done = still.matches ? 1 : Math.min(Math.max(time - start, 0) / GROWS, 1);
      now = from + (share - from) * done;
      draw(now);
      if (done < 1) pace.next(step, 33);
    };
    pace.next(step);
  };
}
