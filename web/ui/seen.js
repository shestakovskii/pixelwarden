// Pictures are painted when somebody can see them, a few in each frame. There are more than a hundred of them, most in
// closed windows, and a new theme or light changes them all: painted at once they would stop the page for a third of a second.
import { inWindow } from "./dom.js";

const BUDGET = 6; // ms of a frame

const waiting = new WeakMap(); // canvas out of sight: how to paint it
const due = new Map(); // canvas in sight: the same
const inSight = new WeakSet();
let frame = 0;

function work() {
  const start = performance.now();
  for (const [canvas, paint] of due) {
    due.delete(canvas);
    paint();
    if (performance.now() - start > BUDGET) break;
  }
  frame = due.size ? requestAnimationFrame(work) : 0;
}
function soon(canvas, paint) {
  due.set(canvas, paint);
  frame ||= requestAnimationFrame(work);
}

const watcher = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting) {
      inSight.delete(target);
      continue;
    }
    inSight.add(target);
    if (waiting.has(target)) soon(target, waiting.get(target));
    waiting.delete(target);
  }
}, { rootMargin: "120px" });

// The page that comes now is painted while it is still covered.
globalThis.addEventListener?.("pw:page", () => {
  for (const canvas of document.querySelectorAll("canvas")) {
    if (!waiting.has(canvas) || !inWindow(canvas)) continue;
    soon(canvas, waiting.get(canvas));
    waiting.delete(canvas);
  }
});

/** paint() runs in one of the next frames if the canvas is in sight, else as soon as it is. Of several calls only the last counts. */
export function paintWhenSeen(canvas, paint) {
  if (inSight.has(canvas)) {
    soon(canvas, paint);
    return;
  }
  waiting.set(canvas, paint);
  watcher.observe(canvas); // once more is no harm
}
