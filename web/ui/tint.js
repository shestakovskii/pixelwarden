// The page takes the colour of his light, softly. style.css has the colours; whoever paints on a canvas hears "pw:theme"
// when it is over, and those who paint in every frame follow while isTinting().
import { still } from "./motion.js";

const SOFT = 800; // ms, the same as in style.css
const root = document.documentElement;
let timer = 0;

export const isTinting = () => "tint" in root.dataset;

export function tintPage(colour) {
  if (root.dataset.colour === colour) return;
  if (!still.matches) root.dataset.tint = "";
  root.dataset.colour = colour;
  clearTimeout(timer);
  timer = setTimeout(() => {
    delete root.dataset.tint;
    window.dispatchEvent(new Event("pw:theme"));
  }, still.matches ? 0 : SOFT);
}
