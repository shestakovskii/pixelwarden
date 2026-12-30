// A picture of a thing that turns once round itself, drawn anew for every step. It stands while the page may not move.
import { createPace, still } from "./motion.js";

const FRAME = 45; // ms

/**
 * draw(turn): paints it turned by so many radians. seconds: for one turn. once: it stops after the first.
 * wanted(): whether it can be seen; if not, it stops at the front. stop() leaves it as it is, finish() lets it come round to the front.
 */
export function spin(draw, { seconds = 5, once = false, wanted = () => true } = {}) {
  const pace = createPace();
  const from = performance.now();
  const turnsAt = (time) => Math.max((time - from) / 1000 / seconds, 0);
  let last = once ? 1 : Infinity;
  function stop() {
    pace.stop();
    still.removeEventListener("change", rest);
  }
  function rest() {
    stop();
    draw(0);
  }
  function step(time) {
    if (!wanted()) return rest(); // nobody draws it again when it comes back
    const turns = turnsAt(time);
    if (turns >= last) return rest();
    draw((turns % 1) * 2 * Math.PI);
    pace.next(step, FRAME, time);
  }
  draw(0);
  if (!still.matches) {
    still.addEventListener("change", rest);
    pace.next(step, FRAME);
  }
  return { stop, finish: () => (last = Math.ceil(turnsAt(performance.now()))) };
}
