// The page takes the colour of his light, softly: a picture of the page as it was fades over the new one. So the browser
// works the colours out once and not in every frame. Whoever paints on a canvas hears "pw:theme".
import { still } from "./motion.js";

const root = document.documentElement;
let current = null;
let wanted = null; // the page may still be on its way to it

export function tintPage(colour) {
  if ((wanted ?? root.dataset.colour) === colour) return;
  wanted = colour;
  const change = () => {
    root.dataset.colour = colour;
    window.dispatchEvent(new Event("pw:theme"));
  };
  // The first time it is only said, the page has that colour already.
  if (!root.dataset.colour || still.matches || document.hidden || !document.startViewTransition) {
    change();
    return;
  }
  root.dataset.tint = "";
  const own = (current = document.startViewTransition(change));
  own.ready.catch(() => {}); // another colour was chosen, or the window was hidden: the colours are right all the same
  own.finished.finally(() => {
    if (current === own) delete root.dataset.tint;
  });
}
