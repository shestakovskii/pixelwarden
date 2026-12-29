// The page takes the colour of his light, softly: a picture of the page as it was fades over the new one. So the browser
// works the colours out once and not in every frame. Whoever paints on a canvas hears "pw:theme".
import { canCross, cross } from "./cross.js";
import { still } from "./motion.js";

const root = document.documentElement;
let wanted = null; // the page may still be on its way to it

export function tintPage(colour) {
  if ((wanted ?? root.dataset.colour) === colour) return;
  wanted = colour;
  const change = () => {
    root.dataset.colour = colour;
    window.dispatchEvent(new Event("pw:theme"));
  };
  // The first time it is only said, the page has that colour already.
  if (!root.dataset.colour || still.matches || !canCross()) {
    change();
    return;
  }
  cross("tint", change);
}
