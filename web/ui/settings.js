import { markEntry } from "./chapters.js";
import { $, element } from "./dom.js";
import { LOCALES, getLocale, setLocale } from "./i18n/i18n.js";
import { still } from "./motion.js";

const remember = (name, value) => {
  try {
    localStorage.setItem(`pixelwarden.${name}`, value);
  } catch {
    // Private mode: the choice lasts until the page is closed.
  }
};

const recall = (name) => {
  try {
    return localStorage.getItem(`pixelwarden.${name}`);
  } catch {
    return null;
  }
};

function createSwitch(id, name, values, initial) {
  const root = document.documentElement;
  const saved = recall(name);
  root.dataset[name] = values.includes(saved) ? saved : initial;
  $(id).addEventListener("click", () => {
    const next = values[(values.indexOf(root.dataset[name]) + 1) % values.length];
    root.dataset[name] = next;
    remember(name, next);
    window.dispatchEvent(new Event("pw:theme"));
  });
}

function createMotionSwitch() {
  const button = $("motion-toggle");
  const mark = () => button.setAttribute("aria-pressed", String(!still.matches));
  button.addEventListener("click", () => still.toggle());
  still.addEventListener("change", mark);
  mark();
}

const SLIDE = 260; // ms

/** The blue plate moves from the entry that was chosen before to the new one. */
function slidePlate(from, to) {
  if (from === to || still.matches) return 0;
  const start = from ? `translateY(${from.getBoundingClientRect().top - to.getBoundingClientRect().top}px)` : "scaleX(0)";
  to.animate([{ transform: start }, { transform: "none" }], { duration: SLIDE, easing: "steps(8)", pseudoElement: "::before" });
  return SLIDE + 120;
}

/** Buttons of the header that open a panel under them. One at a time. */
function createPanels() {
  const openers = [...document.querySelectorAll(".opener")];
  const panelOf = (opener) => $(opener.getAttribute("aria-controls"));
  const toggle = (opener, open) => {
    panelOf(opener).hidden = !open;
    opener.setAttribute("aria-expanded", String(open));
  };
  const closeAll = (except) => {
    for (const opener of openers) if (opener !== except) toggle(opener, false);
  };
  for (const opener of openers) {
    opener.addEventListener("click", () => {
      closeAll(opener);
      toggle(opener, panelOf(opener).hidden);
    });
    panelOf(opener).addEventListener("click", (event) => {
      const entry = event.target.closest("a, button");
      if (!entry) return;
      if (entry.target === "_blank") return toggle(opener, false);
      const before = panelOf(opener).querySelector("[aria-current='true']");
      if (entry.matches("a")) markEntry(entry);
      else for (const other of panelOf(opener).querySelectorAll("button")) other.setAttribute("aria-current", String(other === entry));
      // Long enough to see where the plate went.
      setTimeout(() => toggle(opener, false), slidePlate(before, entry));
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
    const open = openers.find((opener) => !panelOf(opener).hidden);
    if (!open) return;
    event.preventDefault(); // on a narrow screen the menu around the panel stays
    toggle(open, false);
    open.focus();
  });
}

/** A flag drawn with 16 by 12 squares. */
function pixelFlag(url) {
  const canvas = element("canvas", "", { "aria-hidden": "true", width: 16, height: 12 });
  const image = new Image();
  image.onload = () => canvas.getContext("2d").drawImage(image, 0, 0, 16, 12);
  image.src = url;
  return canvas;
}

function createLanguageMenu() {
  const menu = $("lang-menu");
  const opener = $("lang-button");

  function render() {
    const current = LOCALES.find(({ code }) => code === getLocale());
    opener.replaceChildren(pixelFlag(current.flag), element("span", current.name));
    menu.replaceChildren(
      ...LOCALES.map(({ code, name, flag }) => {
        const choice = element("button", "", { type: "button", lang: code, "aria-current": String(code === current.code) });
        choice.append(pixelFlag(flag), element("span", name));
        choice.addEventListener("click", () => {
          opener.focus();
          // The list is made again in the new language, so the plate gets there first.
          setTimeout(() => setLocale(code), still.matches ? 0 : SLIDE);
        });
        const item = element("li");
        item.append(choice);
        return item;
      }),
    );
  }

  window.addEventListener("pw:locale", render);
  render();
}

export function initSettings() {
  createSwitch("theme-toggle", "theme", ["dark", "light"], "dark");
  createMotionSwitch();
  createLanguageMenu();
  createPanels();
}
