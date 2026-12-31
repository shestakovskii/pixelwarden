// The numbers of the nine steps stand on plates made like the card of a wallet: the same pattern, cut in small.
import { loadScenery, paintBackdrop } from "../profile/scenery.js";
import { COLOURS } from "../profile/things.js";

const CELL = [5, 8]; // px of a letter of the pattern
const SIDE = [520, 480]; // px, more than the largest plate has; a plate shows the middle of the picture
const RED = "#ff8b8b"; // on the plates of the steps that do harm

/** list: styles in slides.css show --plate and --plate-red on it. */
export async function createPlates(list, store) {
  let drawn = "";
  function paint() {
    const { colour, backdrop } = store.data;
    if (drawn === `${colour} ${backdrop}`) return;
    drawn = `${colour} ${backdrop}`;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = SIDE.map((side) => Math.round(side * ratio));
    const context = canvas.getContext("2d");
    for (const [name, light] of [["--plate", COLOURS[colour][0]], ["--plate-red", RED]]) {
      context.clearRect(0, 0, canvas.width, canvas.height);
      paintBackdrop(context, backdrop, { cell: CELL.map((size) => size * ratio), colours: [light, "#ffffff"], strength: () => 0.75 });
      list.style.setProperty(name, `url("${canvas.toDataURL()}")`);
    }
  }
  await Promise.all([loadScenery(), document.fonts.load('700 12px "JetBrains Mono Variable"')]);
  paint();
  store.addEventListener("change", paint);
}
