// The card on the main page: how a wallet looks here. It has the light and the background of the visitor's warden.
import { loadLetters } from "../backdrop/glyphs.js";
import { loadScenery, paintBackdrop } from "../profile/scenery.js";
import { COLOURS } from "../profile/things.js";

const CELL = [9, 14]; // px of a letter of the pattern

export async function createSample(card, store) {
  const canvas = card.querySelector("canvas");
  function paint() {
    const { colour, backdrop } = store.data;
    const [light, deep] = COLOURS[colour];
    card.style.setProperty("--card", light);
    card.style.setProperty("--card-deep", deep);
    const { clientWidth: width, clientHeight: height } = card;
    if (!width) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    [canvas.width, canvas.height] = [Math.round(width * ratio), Math.round(height * ratio)];
    paintBackdrop(canvas.getContext("2d"), backdrop, { cell: CELL.map((size) => size * ratio), colours: [light, "#ffffff"], strength: (at) => 0.25 + 0.65 * at });
  }
  await Promise.all([loadScenery(), loadLetters()]);
  new ResizeObserver(paint).observe(card);
  store.addEventListener("change", paint);
}
