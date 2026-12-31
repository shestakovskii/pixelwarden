// The menus of the header: what opens a panel, the plate that glides under them, and the mark of where the visitor is.
import { choices } from "./choices.js";
import { $, element } from "./dom.js";
import { still } from "./motion.js";

const SLIDE = 260; // ms
const UNROLL = 240; // ms a panel takes to open...
const ROLL = 280; // ms, ...and to close
const INTENT = 90; // ms the pointer rests on an entry before its panel opens
const AWAY = 240; // ms the pointer may leave a panel, the gap above it included
const wide = matchMedia("(min-width: 1101px)");

let onMark = () => {};
/** The entry of the menus where the visitor is now. Nothing: no entry leads here. */
export function markEntry(entry) {
  for (const link of document.querySelectorAll("#menu .panel a[href^='#']")) {
    if (link === entry) link.setAttribute("aria-current", "true");
    else link.removeAttribute("aria-current");
  }
  onMark();
}

/** The blue plate moves from the entry that was chosen before to the new one. */
function slidePlate(from, to) {
  if (from === to || still.matches) return 0;
  const start = from ? `translateY(${from.getBoundingClientRect().top - to.getBoundingClientRect().top}px)` : "scaleX(0)";
  to.animate([{ transform: start }, { transform: "none" }], { duration: SLIDE, easing: "steps(8)", pseudoElement: "::before" });
  return SLIDE + 120;
}

/** A panel comes out from under its entry row by row, and goes back there. */
const ROLLED = { clipPath: "inset(0 0 100% 0)", translate: "0 -14px", opacity: 0.3 };
const OPEN = { clipPath: "inset(0 0 0 0)", translate: "0 0", opacity: 1 };

function open(panel) {
  const { clipPath, translate, opacity } = getComputedStyle(panel);
  const halfway = panel.classList.contains("is-closing"); // it goes on from where it is
  for (const running of panel.getAnimations()) running.cancel();
  panel.classList.remove("is-closing");
  panel.hidden = false;
  if (!still.matches) panel.animate([halfway ? { clipPath, translate, opacity } : ROLLED, OPEN], { duration: UNROLL, easing: "steps(8)" });
}
function close(panel) {
  if (still.matches || !panel.checkVisibility()) {
    panel.hidden = true;
    return;
  }
  panel.classList.add("is-closing");
  panel.animate([OPEN, ROLLED], { duration: ROLL, easing: "steps(9)", fill: "forwards" }).onfinish = ({ target }) => {
    panel.hidden = true;
    panel.classList.remove("is-closing");
    target.cancel();
  };
}

export function createMenu() {
  const menu = $("menu");
  const openers = [...document.querySelectorAll(".opener")];
  const panelOf = (opener) => $(opener.getAttribute("aria-controls"));
  const isOpen = (opener) => !panelOf(opener).matches("[hidden], .is-closing");
  const inRow = openers.filter((opener) => !opener.closest(".lang")); // the entries the plate glides under
  const plate = element("span", "", { class: "glide", "aria-hidden": "true" });
  const row = menu.querySelector(".menus") ?? menu;
  row.prepend(plate);
  let pointed = null; // the entry under the pointer or with the focus
  let pinned = null; // opened by a press: it stays when the pointer leaves
  let timer = 0;
  let leaving = 0; // an entry was chosen: its panel closes in a moment, unless something else is pressed before

  /** Under the entry that is open, or pointed at; else a line under the one that leads to this page. */
  function glide() {
    const here = inRow.find((opener) => panelOf(opener).querySelector("[aria-current='true']"));
    const active = inRow.find(isOpen) ?? pointed;
    const goal = active ?? here;
    plate.dataset.state = !goal ? "" : !active ? "here" : isOpen(goal) ? "open" : "near";
    if (!goal || !wide.matches) return;
    const box = goal.getBoundingClientRect();
    plate.style.translate = `${box.left - row.getBoundingClientRect().left}px 0`;
    plate.style.width = `${box.width}px`;
  }
  onMark = glide;

  function toggle(opener, wanted) {
    clearTimeout(leaving);
    if (wanted !== isOpen(opener)) (wanted ? open : close)(panelOf(opener));
    opener.setAttribute("aria-expanded", String(wanted));
    if (!wanted && pinned === opener) pinned = null;
    glide();
  }
  function closeAll(except) {
    for (const opener of openers) if (opener !== except && isOpen(opener)) toggle(opener, false);
  }

  for (const opener of openers) {
    opener.addEventListener("click", () => {
      clearTimeout(timer); // the press decides, not the pointer that rests here
      closeAll(opener);
      // Opened by the pointer a moment ago: a press keeps it, it does not take it away.
      const wanted = !isOpen(opener) || pinned !== opener;
      toggle(opener, wanted);
      if (wanted) pinned = opener;
    });
    panelOf(opener).addEventListener("click", (event) => {
      const entry = event.target.closest("a, button");
      if (!entry) return;
      if (entry.target === "_blank") return toggle(opener, false);
      const before = panelOf(opener).querySelector("[aria-current='true']");
      if (entry.matches("a")) markEntry(entry);
      else for (const other of panelOf(opener).querySelectorAll("button")) other.setAttribute("aria-current", String(other === entry));
      // Long enough to see where the plate went.
      clearTimeout(leaving);
      leaving = setTimeout(() => toggle(opener, false), slidePlate(before, entry));
    });
  }

  // A mouse opens a panel by resting on its entry, and from one open panel to the next there is nothing to wait for.
  for (const opener of inRow) {
    const drop = opener.closest(".drop");
    drop.addEventListener("pointerenter", (event) => {
      clearTimeout(timer);
      if (event.pointerType !== "mouse" || !wide.matches) return;
      pointed = opener;
      glide();
      timer = setTimeout(() => {
        if (isOpen(opener)) return;
        closeAll(opener);
        toggle(opener, true);
      }, inRow.some(isOpen) ? 0 : INTENT);
    });
    drop.addEventListener("pointerleave", () => {
      clearTimeout(timer);
      if (pointed === opener) pointed = null;
      timer = setTimeout(() => {
        if (isOpen(opener) && wide.matches && pinned !== opener) toggle(opener, false);
        glide();
      }, AWAY);
    });
    opener.addEventListener("focus", () => {
      pointed = opener;
      glide();
    });
    opener.addEventListener("blur", () => {
      if (pointed === opener) pointed = null;
      glide();
    });
  }

  document.addEventListener("pointerdown", (event) => {
    if (!event.target.closest?.(".drop")) closeAll();
  });
  document.addEventListener("focusin", (event) => {
    closeAll(event.target.closest?.(".drop")?.querySelector(".opener"));
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const opener = openers.find(isOpen);
    if (!opener) return;
    event.preventDefault(); // on a narrow screen the menu around the panel stays
    toggle(opener, false);
    opener.focus({ preventScroll: true });
  });
  for (const name of ["pw:locale", "resize"]) addEventListener(name, () => requestAnimationFrame(glide));
  choices.addEventListener("change", glide);
  document.fonts.ready.then(glide);
}
