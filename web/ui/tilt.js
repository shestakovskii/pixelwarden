// A card that turns a little towards the pointer, with a light that goes over it. What is written on it is cut into it.
// The pointer counts wherever it is in the window, also one that rests while the page turns: then the card takes it up
// a little later, as the warden does. Without movement, and for a finger, the card stays flat.
import { LEAVE, still } from "./motion.js";

const MOST = 8.4; // degrees
const EASE = 0.14; // of the way that is left, in each picture...
const SOFT = 500; // ms: ...and on a page that has just come it gets there slowly
const LATER = LEAVE + 250; // ms from the turn of the page until the card minds the pointer

/** card: its parent has the class .tilt, see card.css. */
export function startTilt(card) {
  const place = card.parentElement;
  const page = card.closest(".chapter") ?? place;
  const fine = matchMedia("(hover: hover) and (pointer: fine)");
  let aim = [0, 0];
  let now = [0, 0];
  let frame = 0;
  let last = null; // where the pointer is, null: not in the window
  let wasHere = false;
  let arriving = 0; // the timer
  let since = -SOFT; // when it began to mind the pointer on this page

  function step(time) {
    frame = 0;
    const ease = EASE * Math.min(Math.max((time - since) / SOFT, 0), 1);
    now = now.map((value, i) => value + (aim[i] - value) * ease);
    const near = now.every((value, i) => Math.abs(value - aim[i]) < 0.002);
    if (near) now = [...aim];
    const [x, y] = now;
    for (const [name, value] of [["--turn-x", x.toFixed(4)], ["--turn-y", y.toFixed(4)]]) place.style.setProperty(name, value);
    place.style.setProperty("--most", `${MOST}deg`);
    if (!near) frame = requestAnimationFrame(step);
  }
  const go = (next) => {
    if (next.every((value, i) => value === aim[i])) return;
    aim = next;
    frame ||= requestAnimationFrame(step);
  };
  /** Is this the page in the window? */
  const isHere = () => {
    const { top, bottom } = page.getBoundingClientRect();
    return top < innerHeight / 2 && bottom > innerHeight / 2;
  };
  function look() {
    if (!last || still.matches || !isHere() || document.querySelector("dialog[open]")) return go([0, 0]);
    const { left, top, width, height } = place.getBoundingClientRect();
    if (!width) return;
    go([Math.tanh((last[0] - left - width / 2) / (width * 0.6)), Math.tanh((last[1] - top - height / 2) / (height * 0.6))]);
  }
  addEventListener("pointermove", ({ clientX, clientY, pointerType }) => {
    if (!fine.matches || pointerType === "touch") return;
    last = [clientX, clientY];
    if (!arriving) look();
  }, { passive: true });
  const root = document.documentElement;
  root.addEventListener("pointerleave", () => {
    last = null;
    go([0, 0]);
  });
  // The page comes or goes: the card turns there, or back once nobody sees it.
  new MutationObserver(() => {
    const isNow = root.dataset.chapter === page.id;
    if (isNow === wasHere) return;
    wasHere = isNow;
    clearTimeout(arriving);
    arriving = setTimeout(() => {
      arriving = 0;
      since = performance.now();
      look();
    }, LATER);
  }).observe(root, { attributeFilter: ["data-chapter"] });
  still.addEventListener("change", () => still.matches && go([0, 0]));
}
