// A card that turns a little towards the pointer, with a light that goes over it. The parts of it lie at different heights.
// Without movement, and for a finger, it stays flat.
import { still } from "./motion.js";

const MOST = 12; // degrees
const EASE = 0.14; // of the way that is left, in each picture

/** card: its parent has the class .tilt, see card.css. */
export function startTilt(card) {
  const place = card.parentElement;
  const room = card.closest(".chapter") ?? place;
  const fine = matchMedia("(hover: hover) and (pointer: fine)");
  let aim = [0, 0];
  let now = [0, 0];
  let frame = 0;

  function step() {
    frame = 0;
    now = now.map((value, i) => value + (aim[i] - value) * EASE);
    const near = now.every((value, i) => Math.abs(value - aim[i]) < 0.002);
    if (near) now = [...aim];
    const [x, y] = now;
    for (const [name, value] of [["--turn-x", x.toFixed(4)], ["--turn-y", y.toFixed(4)]]) place.style.setProperty(name, value);
    place.style.setProperty("--most", `${MOST}deg`);
    if (!near) frame = requestAnimationFrame(step);
  }
  const go = (next) => {
    aim = next;
    frame ||= requestAnimationFrame(step);
  };
  room.addEventListener("pointermove", ({ clientX, clientY, pointerType }) => {
    if (still.matches || !fine.matches || pointerType === "touch") return;
    const { left, top, width, height } = place.getBoundingClientRect();
    if (!width) return;
    go([Math.tanh((clientX - left - width / 2) / (width * 0.6)), Math.tanh((clientY - top - height / 2) / (height * 0.6))]);
  }, { passive: true });
  room.addEventListener("pointerleave", () => go([0, 0]));
  still.addEventListener("change", () => still.matches && go([0, 0]));
}
