import { $, element } from "./dom.js";
import { LOCALES, getLocale, setLocale } from "./i18n/i18n.js";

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

function createLanguageMenu() {
  const menu = $("lang-menu");
  const opener = $("lang-button");
  const toggle = (open) => {
    menu.hidden = !open;
    opener.setAttribute("aria-expanded", String(open));
  };
  const flag = (url) => element("img", "", { src: url, alt: "", width: 20, height: 15 });

  function render() {
    const current = LOCALES.find(({ code }) => code === getLocale());
    opener.replaceChildren(flag(current.flag), element("span", current.name));
    menu.replaceChildren(
      ...LOCALES.map(({ code, name, flag: url }) => {
        const choice = element("button", "", {
          type: "button",
          lang: code,
          "aria-current": String(code === current.code),
        });
        choice.append(flag(url), element("span", name));
        choice.addEventListener("click", async () => {
          toggle(false);
          opener.focus();
          await setLocale(code);
        });
        const item = element("li");
        item.append(choice);
        return item;
      }),
    );
  }

  opener.addEventListener("click", () => toggle(menu.hidden));
  document.addEventListener("click", (event) => {
    if (!menu.contains(event.target) && !opener.contains(event.target)) toggle(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !menu.hidden) {
      toggle(false);
      opener.focus();
    }
  });
  window.addEventListener("pw:locale", render);
  toggle(false);
  render();
}

export function initSettings() {
  const dark = matchMedia("(prefers-color-scheme: dark)").matches;
  createSwitch("theme-toggle", "theme", ["light", "dark"], dark ? "dark" : "light");
  createSwitch("palette-toggle", "palette", ["violet", "teal"], "violet");
  createLanguageMenu();
}
