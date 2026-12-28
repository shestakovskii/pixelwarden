// Hats and glasses on the last letters of the headings, in every language. A press takes one off.
import { element } from "./dom.js";
import { burst } from "./fx/fx.js";
import { ON_WORDS } from "./profile/things.js";

const REACH = 90; // px between the hand and the end of a heading
const HIGHEST = 0.5; // of the size of the letters
const WIDEST = 1.05;
const pen = document.createElement("canvas").getContext("2d");

/** How high the last letter of a heading stands over the line, in sizes of the letters: a hat lies on it, not over it. */
function topOf(heading) {
  const letter = heading.textContent.match(/\p{L}(?=\P{L}*$)/u)?.[0] ?? "x";
  const { fontWeight, fontFamily } = getComputedStyle(heading);
  pen.font = `${fontWeight} 100px ${fontFamily}`;
  return pen.measureText(letter).actualBoundingBoxAscent / 100;
}

/** sizeOf(slot, value): { width, height } in cubes; drawIcon(canvas, slot, value) paints a thing, filling the canvas. */
export function createHeadings({ store, sizeOf, drawIcon }) {
  // The text of these is written anew with each language, so their ends are looked up by the key of the text.
  const headings = [...document.querySelectorAll("main h1 [data-i18n], main h2[data-i18n], footer h2[data-i18n]")];
  const ends = new Map();

  function wear(key, name) {
    const end = ends.get(key);
    const wears = name ? `${name} ${store.data.colour}` : ""; // the light on him colours these too
    if (end.dataset.wears === wears) return;
    end.dataset.wears = wears;
    end.replaceChildren();
    if (!name) return;
    const [slot, value] = name.split(".");
    const { width, height } = sizeOf(slot, value);
    const scale = Math.min(WIDEST / width, HIGHEST / height);
    const canvas = element("canvas", "", { class: `word-${slot}`, width: width * 4, height: height * 4 });
    canvas.style.width = `${width * scale}em`;
    canvas.style.height = `${height * scale}em`;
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
      end.classList.toggle("after-dot", /[.!?]$/.test(heading.textContent)); // on the letter, not on the dot
      end.style.setProperty("--letter", `${topOf(heading)}em`);
      heading.append(end);
      ends.set(heading.dataset.i18n, end);
    }
    render();
  }

  store.addEventListener("change", render);
  window.addEventListener("pw:locale", renew);
  window.addEventListener("pw:theme", renew);
  document.fonts.ready.then(renew); // the letters of the pixel font have other heights
  renew();

  return {
    keys: headings.map((heading) => heading.dataset.i18n),
    /** Something was let go at this point of the page. True when a heading has taken it. */
    take(slot, value, x, y) {
      if (!ON_WORDS.includes(slot)) return false;
      const near = [...ends].map(([key, end]) => {
        const box = end.getBoundingClientRect();
        const seen = box.top > 0 && box.bottom < innerHeight && end.checkVisibility();
        return { key, away: seen ? Math.hypot(box.x - x, box.y - y) : Infinity };
      }).sort((a, b) => a.away - b.away)[0];
      if (near.away > REACH) return false;
      store.dressWord(near.key, `${slot}.${value}`);
      burst(x, y);
      return true;
    },
  };
}
