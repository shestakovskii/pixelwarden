// The drawings that stand in place of paragraphs. Each is a piece of HTML with a style of its own, scoped under .g-<name>.
// Of some there are several, see choices.js.
import { choices } from "../choices.js";
import { applyI18n } from "../i18n/i18n.js";
import { drawBroken } from "./broken.js";

const pieces = import.meta.glob("./*.html", { query: "?raw", import: "default", eager: true });
import.meta.glob("./*.css", { eager: true });

const SEVERAL = {
  intro: { scene: "intro-scene", pair: "intro-pair", lanes: "intro" },
  rules: { coins: "rules-coins", meter: "rules-meter", squares: "rules" },
  limits: { guard: "limits-guard", shield: "limits-shield", wall: "limits" },
  past: { shields: "past-shields", wall: "past" },
};
const nameOf = (graphic) => SEVERAL[graphic]?.[choices[graphic]] ?? graphic;

function place(node) {
  const name = nameOf(node.dataset.graphic);
  if (node.dataset.shown === name) return false;
  node.dataset.shown = name;
  node.innerHTML = pieces[`./${name}.html`] ?? "";
  for (const svg of node.querySelectorAll("[data-lost]")) drawBroken(svg);
  // He himself stands beside this one, so it leaves him his half of the page.
  if (node.dataset.graphic === "limits") {
    const page = node.closest(".chapter");
    page.dataset.mood = name === "limits-guard" ? "guarding" : "veil";
    page.classList.toggle("is-wide", name !== "limits-guard");
  }
  return true;
}

/** Before the texts are translated: the words in them have keys like all others. */
export function placeGraphics() {
  document.body.insertAdjacentHTML("beforeend", pieces["./parts.html"]);
  const nodes = [...document.querySelectorAll("[data-graphic]")];
  nodes.forEach(place);
  choices.addEventListener("change", () => {
    const fresh = nodes.filter(place);
    fresh.forEach(applyI18n);
    if (fresh.length) dispatchEvent(new Event("pw:graphics"));
  });

  // Both cases by turns until the visitor takes one himself; then that one goes on.
  document.addEventListener("animationend", ({ target }) => {
    const root = target.matches("[data-run]") && target.closest("[data-plays]");
    if (!root || root.classList.contains("is-held")) return;
    root.querySelector("input:not(:checked)").checked = true;
  });
  document.addEventListener("input", ({ target }) => target.closest("[data-plays]")?.classList.add("is-held"));
}

/** What he does when a case of page 06 is chosen: he shakes his head, or it goes past him. */
export function onCase(react) {
  document.addEventListener("input", ({ target }) => {
    if (target.closest(".g-limits.is-guard")) react(["swap", "real"].includes(target.value) ? "held" : "harm");
  });
}
