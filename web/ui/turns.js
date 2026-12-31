// A page turns: a line wipes the old one away and brings the new one. The old page is gone before the new one comes, so nothing lies on top of each other.
import { element } from "./dom.js";
import { COME, LEAVE } from "./motion.js";

/** The part of a page between two heights of the window (0 is its top, 1 its bottom) as a clip-path. */
function band(node, from, to) {
  const box = node.getBoundingClientRect();
  return `inset(${from * innerHeight - box.top}px -40px ${box.bottom - to * innerHeight}px -40px)`;
}

export function createTurns() {
  const line = element("div", "", { class: "turn-line", "aria-hidden": "true", hidden: "" });
  document.body.append(line);
  const pages = [document.querySelector("main"), document.querySelector("footer")];
  let running = [];

  function play(node, frames, options) {
    const animation = node.animate(frames, { fill: "both", ...options });
    running.push(animation);
  }
  const both = (frames, options) => pages.forEach((page) => play(page, frames(page), options));
  /** The line runs along the edge between what is seen and what is not. dir: 1 is down. */
  function runLine(page, dir, duration, easing) {
    const { left, width } = page.getBoundingClientRect();
    const [from, to] = dir > 0 ? [1, 0] : [0, 1];
    line.hidden = false;
    line.style.left = `${left}px`;
    line.style.width = `${width}px`;
    play(line, { translate: [`0 ${from * innerHeight}px`, `0 ${to * innerHeight}px`] }, { duration, easing });
  }

  function stop() {
    running.forEach((animation) => animation.cancel());
    running = [];
    line.hidden = true;
  }

  return {
    leave(page, dir) {
      stop();
      both((node) => ({ clipPath: [band(node, 0, 1), dir > 0 ? band(node, 0, 0) : band(node, 1, 1)] }), { duration: LEAVE, easing: "linear" });
      runLine(page, dir, LEAVE, "linear");
    },
    come(page, dir) {
      stop();
      both((node) => ({ clipPath: [dir > 0 ? band(node, 1, 1) : band(node, 0, 0), band(node, 0, 1)] }), { duration: COME, easing: "ease-out" });
      runLine(page, dir, COME, "ease-out");
    },
    stop,
  };
}
