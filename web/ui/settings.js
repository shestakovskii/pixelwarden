import { dawn } from "./dawn.js";
import { $, element } from "./dom.js";
import { LOCALES, getLocale, setLocale } from "./i18n/i18n.js";
import { createMenu } from "./menu.js";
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
    dawn($(id), () => {
      const next = values[(values.indexOf(root.dataset[name]) + 1) % values.length];
      root.dataset[name] = next;
      remember(name, next);
      window.dispatchEvent(new Event("pw:theme"));
    });
  });
}

function createMotionSwitch() {
  const button = $("motion-toggle");
  const mark = () => button.setAttribute("aria-pressed", String(!still.matches));
  button.addEventListener("click", () => still.toggle());
  still.addEventListener("change", mark);
  mark();
}

const SLIDE = 260; // ms, as in menu.js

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
          opener.focus({ preventScroll: true }); // the bar is sticky: the browser would move the page to reach it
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
  createMenu();
}
