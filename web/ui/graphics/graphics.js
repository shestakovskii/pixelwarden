// The drawings that stand in place of paragraphs. Each is a piece of HTML with a style of its own, scoped under .g-<name>.
const pieces = import.meta.glob("./*.html", { query: "?raw", import: "default", eager: true });
import.meta.glob("./*.css", { eager: true });

/** Before the texts are translated: the words in them have keys like all others. */
export function placeGraphics(root = document) {
  for (const node of root.querySelectorAll("[data-graphic]")) node.innerHTML = pieces[`./${node.dataset.graphic}.html`] ?? "";
}
