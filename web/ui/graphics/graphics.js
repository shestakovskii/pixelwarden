// The drawings that stand in place of paragraphs. Each is a piece of HTML with a style of its own; what they share is in parts.html and parts.css.
import { drawBroken } from "./broken.js";

const pieces = import.meta.glob("./*.html", { query: "?raw", import: "default", eager: true });
import.meta.glob("./*.css", { eager: true });

/** Before the texts are translated: the words in them have keys like all others. */
export function placeGraphics() {
  document.body.insertAdjacentHTML("beforeend", pieces["./parts.html"]);
  for (const node of document.querySelectorAll("[data-graphic]")) node.innerHTML = pieces[`./${node.dataset.graphic}.html`];
  for (const svg of document.querySelectorAll("[data-lost]")) drawBroken(svg);

  // Both cases by turns until the visitor takes one or comes to them with the keyboard; then that one goes on.
  document.addEventListener("animationend", ({ target }) => {
    const root = target.matches("[data-run]") && target.closest("[data-plays]");
    if (!root || root.classList.contains("is-held")) return;
    root.querySelector("input:not(:checked)").checked = true;
  });
  for (const name of ["input", "focusin"]) document.addEventListener(name, ({ target }) => target.closest("[data-plays]")?.classList.add("is-held"));
}

/** What he does when a case of page 06 is chosen: he stops it, or it goes past him. */
export function onCase(react) {
  document.addEventListener("input", ({ target }) => {
    if (target.closest(".g-limits")) react(["swap", "real"].includes(target.value) ? "held" : "harm");
  });
}
