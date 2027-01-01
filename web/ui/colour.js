import { drawing } from "./dom.js";

let probe;
const known = new Map(); // reading a pixel is slow, and the same few colours are asked for again and again

/** Any CSS colour to [r, g, b, alpha], each from 0 to 1. */
export function rgba(text) {
  if (!known.has(text)) {
    probe ??= drawing(1, 1).getContext("2d", { willReadFrequently: true }); // or the graphics card has to be asked
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = "#000"; // stays when the text is not a colour
    probe.fillStyle = text;
    probe.fillRect(0, 0, 1, 1);
    known.set(text, [...probe.getImageData(0, 0, 1, 1).data].map((value) => value / 255));
  }
  return known.get(text);
}

/** The colour that a CSS variable of the page has now, without its alpha. */
export const colourOf = (name) => rgba(getComputedStyle(document.documentElement).getPropertyValue(name).trim()).slice(0, 3);
