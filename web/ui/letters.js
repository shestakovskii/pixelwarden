// Words made of single letters, so each one can move: the name plate and the headings.
import { still } from "./motion.js";

const NOISE = "#%&@*+=<>/x01";
/** Any sign that is no letter. */
export const sign = () => NOISE[Math.floor(Math.random() * NOISE.length)];

/** The same letter once more for its glow, see #plate in styles/warden.css. */
function show(part, letter) {
  part.textContent = letter;
  part.dataset.letter = letter;
}

/** Splits a text into letters that the styles can move one by one. Screen readers get the whole text. */
export function setLetters(node, text) {
  if (node.dataset.text === text) return;
  node.dataset.text = text;
  const shown = document.createElement("span");
  shown.setAttribute("aria-hidden", "true");
  [...text].forEach((letter, i) => {
    const part = document.createElement("i");
    show(part, letter === " " ? "\u00a0" : letter);
    part.style.setProperty("--i", i);
    shown.append(part);
  });
  const spoken = document.createElement("span");
  spoken.className = "sr-only";
  spoken.textContent = text;
  node.replaceChildren(shown, spoken);
}

/** Shows random signs that settle into the right letters from left to right. */
export function decode(node, duration = 620) {
  const letters = [...node.querySelectorAll("i")];
  // From the text itself: another run may still be showing its random signs.
  const right = [...(node.dataset.text ?? "")].map((letter) => (letter === " " ? "\u00a0" : letter));
  if (still.matches || !letters.length) return;
  const start = performance.now();
  const step = (time) => {
    const done = (time - start) / duration;
    letters.forEach((letter, i) => {
      const settled = done >= 1 || i / letters.length < done;
      show(letter, settled || right[i] === "\u00a0" ? right[i] : sign());
    });
    if (done < 1 && node.isConnected && letters[0].isConnected) setTimeout(() => requestAnimationFrame(step), 40);
  };
  requestAnimationFrame(step);
}
