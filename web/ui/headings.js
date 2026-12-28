// Hats and glasses on the last letters of the headings, in every language. A press takes one off.
import { element } from "./dom.js";
import { burst } from "./fx/fx.js";
import { still } from "./motion.js";
import { ON_WORDS } from "./profile/things.js";

const REACH = 130; // px between the hand and the edge of a place on a heading
const HIGHEST = 0.56; // of the size of the letters
const WIDE = 0.86; // the least width: a hat for a thin letter covers its neighbour too
// How a thing sits on a letter. wide: how much wider than the letter; bottom(top): where its lower edge is.
const FIT = {
  hat: { wide: 1.7, bottom: (top) => top - 0.1 }, // the front edge comes down over the letter
  glasses: { wide: 1.7, bottom: (top) => top * 0.42 },
};
/** Taken off: it hops up, turns and is gone. */
const AWAY = {
  frames: [
    { translate: "-50% 0", opacity: 1 },
    { translate: "-50% -0.28em", rotate: "-8deg", opacity: 1, offset: 0.35 },
    { translate: "-20% -0.75em", rotate: "38deg", scale: 0.6, opacity: 0 },
  ],
  timing: { duration: 420, easing: "cubic-bezier(0.3, 0, 0.6, 1)", fill: "forwards" },
};
const pen = document.createElement("canvas").getContext("2d");

/** The last letter of a heading, in sizes of the letters: its top over the line, its width, its middle from the end of the text. */
function letterOf(heading) {
  const [, letter, rest] = heading.textContent.match(/(\p{L})(\P{L}*)$/u) ?? ["", "x", ""];
  const { fontWeight, fontFamily } = getComputedStyle(heading);
  pen.font = `${fontWeight} 100px ${fontFamily}`;
  const { actualBoundingBoxAscent: top, actualBoundingBoxLeft: left, actualBoundingBoxRight: right } = pen.measureText(letter);
  return { top: top / 100, wide: (left + right) / 100, middle: ((right - left) / 2 - pen.measureText(letter + rest).width) / 100 };
}

/** sizeOf(slot, value): { width, height } in cubes; drawIcon(canvas, slot, value) paints a thing, filling the canvas. */
export function createHeadings({ store, sizeOf, drawIcon }) {
  // The text of these is written anew with each language, so their ends are looked up by the key of the text.
  const headings = [...document.querySelectorAll("main h1 [data-i18n], main h2[data-i18n], footer h2[data-i18n]")];
  const ends = new Map();
  const letters = new Map();
  let aim = null; // the place that would take what is in the hand

  /** Where a thing sits on the last letter: its size, its middle and its lower edge, in sizes of the letters. */
  function fit(key, slot, value) {
    const letter = letters.get(key);
    const { width, height } = sizeOf(slot, value);
    const scale = Math.min(Math.max(letter.wide * FIT[slot].wide, WIDE) / width, HIGHEST / height);
    return { width: width * scale, height: height * scale, middle: letter.middle, bottom: FIT[slot].bottom(letter.top) };
  }

  function wear(key, name) {
    const end = ends.get(key);
    const wears = name ? `${name} ${store.data.colour}` : ""; // the light on him colours these too
    if (end.dataset.wears === wears) return;
    const old = end.dataset.wears?.split(" ")[0]; // a new light is no reason to take it off
    end.dataset.wears = wears;
    const off = end.querySelector("canvas:not(.is-off)");
    if (off && old !== name && !still.matches) {
      off.classList.add("is-off");
      off.animate(AWAY.frames, AWAY.timing).finished.finally(() => off.remove());
    } else off?.remove();
    if (!name) return;
    const [slot, value] = name.split(".");
    const { width, height } = sizeOf(slot, value);
    const place = fit(key, slot, value);
    const canvas = element("canvas", "", { class: `word-${slot}`, width: width * 4, height: height * 4 });
    Object.assign(canvas.style, { width: `${place.width}em`, height: `${place.height}em`, left: `${place.middle}em`, bottom: `${place.bottom}em` });
    drawIcon(canvas, slot, value);
    canvas.addEventListener("click", () => {
      const box = canvas.getBoundingClientRect();
      burst(box.x + box.width / 2, box.y + box.height / 2);
      store.dressWord(key, null);
    });
    end.append(canvas);
  }
  function render() {
    for (const [key] of ends) wear(key, store.data.words[key]);
  }
  /** The text was written or the colours have changed. */
  function renew() {
    for (const heading of headings) {
      ends.get(heading.dataset.i18n)?.remove();
      const end = element("span", "", { class: "word-end", "aria-hidden": "true" });
      const letter = letterOf(heading);
      for (const [name, size] of Object.entries(letter)) end.style.setProperty(`--${name}`, `${size}em`);
      heading.append(end);
      ends.set(heading.dataset.i18n, end);
      letters.set(heading.dataset.i18n, letter);
    }
    render();
  }

  store.addEventListener("change", render);
  window.addEventListener("pw:locale", renew);
  window.addEventListener("pw:theme", renew);
  document.fonts.ready.then(renew); // the letters of the pixel font have other heights
  renew();

  /** The nearest place in the window that would take this thing from a hand at this point of the page, or null. */
  function nearest(slot, value, x, y) {
    if (!ON_WORDS.includes(slot)) return null;
    let best = null;
    for (const [key, end] of ends) {
      const line = end.getBoundingClientRect();
      if (line.top < 0 || line.bottom > innerHeight || !end.checkVisibility()) continue;
      const size = parseFloat(getComputedStyle(end).fontSize);
      const { width, height, middle, bottom } = fit(key, slot, value);
      const place = { key, x: line.x + middle * size, y: line.bottom - (bottom + height / 2) * size, width: width * size };
      const gap = (from, to, half) => Math.max(Math.abs(from - to) - half, 0);
      const tall = (bottom + height) * size; // the letter counts too, not only the thing on it
      const away = Math.hypot(gap(x, place.x, place.width / 2), gap(y, line.bottom - tall / 2, tall / 2));
      if (away <= REACH && away < (best?.away ?? Infinity)) best = { ...place, away };
    }
    return best;
  }
  function light(key) {
    if (aim === key) return;
    ends.get(aim)?.classList.remove("is-aim");
    ends.get(key)?.classList.add("is-aim");
    aim = key;
  }

  return {
    keys: headings.map((heading) => heading.dataset.i18n),
    /** The place that draws a thing out of the hand now: { x, y, width } on the page, or null. No thing: nothing is held. */
    seek(slot, value, x, y) {
      const place = slot ? nearest(slot, value, x, y) : null;
      light(place?.key ?? null);
      return place;
    },
    /** Something was let go at this point of the page. True when a heading has taken it. */
    take(slot, value, x, y) {
      const place = nearest(slot, value, x, y);
      light(null);
      if (!place) return false;
      store.dressWord(place.key, `${slot}.${value}`);
      burst(place.x, place.y);
      return true;
    },
  };
}
