import { canCross, cross } from "./cross.js";
import { dawn } from "./dawn.js";
import { $, element, flagOf } from "./dom.js";
import { LOCALES, getLocale, setLocale } from "./i18n/i18n.js";
import { createMenu } from "./menu.js";
import { still } from "./motion.js";
import { notify } from "./notices.js";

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
  const mark = () => $(id).setAttribute("aria-pressed", String(root.dataset[name] !== initial));
  mark();
  $(id).addEventListener("click", () => {
    dawn($(id), () => {
      const next = values[(values.indexOf(root.dataset[name]) + 1) % values.length];
      root.dataset[name] = next;
      mark();
      remember(name, next);
      window.dispatchEvent(new Event("pw:theme"));
    });
  });
}

function createMotionSwitch() {
  const button = $("motion-toggle");
  const mark = () => button.setAttribute("aria-pressed", String(!still.matches));
  button.addEventListener("click", () => {
    // Nothing stops in the middle of a movement: the page as it was fades into its calm look.
    if (!still.matches && canCross()) cross("calm", () => still.toggle());
    else still.toggle();
  });
  still.addEventListener("change", mark);
  mark();
}

function createLanguageMenu() {
  const menu = $("lang-menu");
  const opener = $("lang-button");

  function render() {
    const current = LOCALES.find(({ code }) => code === getLocale());
    opener.replaceChildren(flagOf(current.flag), element("span", current.name));
    menu.replaceChildren(
      ...LOCALES.map(({ code, name, flag }) => {
        const choice = element("button", "", { type: "button", lang: code, "aria-current": String(code === current.code) });
        choice.append(flagOf(flag), element("span", name));
        choice.addEventListener("click", () => {
          opener.focus({ preventScroll: true }); // the bar is sticky: the browser would move the page to reach it
          setLocale(code).catch((error) => {
            console.warn("Could not load the language", error);
            render(); // the mark goes back to the language that is still there
            notify("info", ["notice.language"]);
          });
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
