// From the dark page to the light one and back: squares of the new page spread from the button over the old one.
import { still } from "./motion.js";

const SQUARE = 26; // px, as in turns.js
const STEPS = 22;
const TIME = 760; // ms
const ROUGH = 6; // squares: how ragged the edge is

let current = null;

/** Each picture of the way as a clip-path: more and more squares, the near ones first. */
function pictures(x, y) {
  const cols = Math.ceil(innerWidth / SQUARE);
  const rows = Math.ceil(innerHeight / SQUARE);
  const [c0, r0] = [x / SQUARE - 0.5, y / SQUARE - 0.5];
  const far = Math.hypot(Math.max(c0, cols - c0), Math.max(r0, rows - r0));
  const turns = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => (Math.hypot(c - c0, r - r0) + Math.random() * ROUGH) / (far + ROUGH)),
  );
  return Array.from({ length: STEPS }, (_, step) => {
    const until = ((step + 1) / (STEPS + 1)) ** 1.3;
    let path = "";
    turns.forEach((row, r) => {
      for (let c = 0; c < cols; c++) {
        const first = c;
        while (c < cols && row[c] <= until) c++;
        if (c > first) path += `M${first * SQUARE} ${r * SQUARE}h${(c - first) * SQUARE}v${SQUARE}H${first * SQUARE}z`;
      }
    });
    return `path("${path || "M0 0z"}")`;
  });
}

/** change() turns the colours over, at once where the browser cannot show the way or nothing may move. */
export function dawn(button, change) {
  if (still.matches || document.hidden || !document.startViewTransition) {
    change();
    return;
  }
  const root = document.documentElement;
  const box = button.getBoundingClientRect();
  const frames = pictures(box.x + box.width / 2, box.y + box.height / 2);
  root.dataset.dawn = "";
  const own = (current = document.startViewTransition(change));
  own.ready
    .then(() =>
      root.animate(
        [...frames.map((clipPath) => ({ clipPath, easing: "step-end" })), { clipPath: "none" }],
        { duration: TIME, pseudoElement: "::view-transition-new(root)" },
      ),
    )
    .catch(() => {}); // pressed again, or the window was hidden: the colours are right all the same
  own.finished.finally(() => {
    if (current === own) delete root.dataset.dawn;
  });
}
