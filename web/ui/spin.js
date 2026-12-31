// A picture of a thing that turns once round itself, drawn anew for every step. It stands while the page may not move.
import { createPace, still } from "./motion.js";

const FRAME = 45; // ms

/**
 * draw(turn): paints it turned by so many radians. seconds: for one turn. once: it stops after the first.
 * from: where it starts, in turns; at(): where it is now. It stops there, so that the next one goes on from the same side.
 * wanted(): whether it can be seen; if not, it stops at the front. stop() leaves it as it is, finish() lets it come round to the front.
 */
export function spin(draw, { seconds = 5, once = false, from: start = 0, wanted = () => true } = {}) {
  const pace = createPace();
  const from = performance.now();
  const turnsAt = (time) => start + Math.max((time - from) / 1000 / seconds, 0);
  let last = once ? start + 1 : Infinity;
  let at = start;
  function stop() {
    pace.stop();
    still.removeEventListener("change", halt);
  }
  function rest(turns = 0) {
    stop();
    at = turns % 1;
    draw(at * 2 * Math.PI);
  }
  function step(time) {
    if (!wanted()) return rest(); // nobody draws it again when it comes back
    const turns = turnsAt(time);
    if (turns >= last) return rest(last);
    at = turns % 1;
    draw(at * 2 * Math.PI);
    pace.next(step, FRAME, time);
  }
  const halt = () => rest();
  draw(still.matches ? 0 : start * 2 * Math.PI);
  if (!still.matches) {
    still.addEventListener("change", halt);
    pace.next(step, FRAME);
  }
  return { stop, at: () => at, finish: () => (last = Math.ceil(turnsAt(performance.now()))) };
}
