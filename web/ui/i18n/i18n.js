import en from "./locales/en.json" with { type: "json" };

// new URL() instead of "?url" imports: Vite bundles these the same way, and node --test can load this file.
const flag = {
  us: new URL("../../../node_modules/flag-icons/flags/4x3/us.svg", import.meta.url).href,
  es: new URL("../../../node_modules/flag-icons/flags/4x3/es.svg", import.meta.url).href,
  fr: new URL("../../../node_modules/flag-icons/flags/4x3/fr.svg", import.meta.url).href,
  pt: new URL("../../../node_modules/flag-icons/flags/4x3/pt.svg", import.meta.url).href,
  de: new URL("../../../node_modules/flag-icons/flags/4x3/de.svg", import.meta.url).href,
  at: new URL("../../../node_modules/flag-icons/flags/4x3/at.svg", import.meta.url).href,
  pl: new URL("../../../node_modules/flag-icons/flags/4x3/pl.svg", import.meta.url).href,
  cn: new URL("../../../node_modules/flag-icons/flags/4x3/cn.svg", import.meta.url).href,
  tw: new URL("../../../node_modules/flag-icons/flags/4x3/tw.svg", import.meta.url).href,
};

export const LOCALES = [
  { code: "en", name: "English", flag: flag.us },
  { code: "es", name: "Español", flag: flag.es },
  { code: "fr", name: "Français", flag: flag.fr },
  { code: "pt", name: "Português", flag: flag.pt },
  { code: "de", name: "Deutsch", flag: flag.de },
  { code: "de-AT", name: "Deutsch (Österreich)", flag: flag.at },
  { code: "pl", name: "Polski", flag: flag.pl },
  { code: "zh-Hans", name: "简体中文", flag: flag.cn },
  { code: "zh-Hant", name: "繁體中文", flag: flag.tw },
];

const loaders = {
  es: () => import("./locales/es.json", { with: { type: "json" } }),
  fr: () => import("./locales/fr.json", { with: { type: "json" } }),
  pt: () => import("./locales/pt.json", { with: { type: "json" } }),
  de: () => import("./locales/de.json", { with: { type: "json" } }),
  "de-AT": () => import("./locales/de-AT.json", { with: { type: "json" } }),
  pl: () => import("./locales/pl.json", { with: { type: "json" } }),
  "zh-Hans": () => import("./locales/zh-Hans.json", { with: { type: "json" } }),
  "zh-Hant": () => import("./locales/zh-Hant.json", { with: { type: "json" } }),
};
const parents = { "de-AT": "de" };
const STORE = "pw:locale";

let current = "en";
let chain = [en];
let request = 0;

export const getLocale = () => current;

export function t(key, params = {}) {
  const text = chain.find((dict) => dict[key])?.[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (whole, name) => (Object.hasOwn(params, name) ? String(params[name]) : whole));
}

export function applyI18n(root = document) {
  const each = (selector, apply) => {
    if (root.matches?.(selector)) apply(root);
    root.querySelectorAll(selector).forEach(apply);
  };
  each("[data-i18n]", (el) => {
    el.textContent = t(el.getAttribute("data-i18n"));
  });
  each("[data-i18n-attr]", (el) => {
    for (const pair of el.getAttribute("data-i18n-attr").split(";")) {
      const [attr, key] = pair.split(":").map((part) => part.trim());
      if (attr && key) el.setAttribute(attr, t(key));
    }
  });
}

async function use(code, save) {
  if (code !== "en" && !Object.hasOwn(loaders, code)) throw new Error(`Unknown locale: ${code}`);
  const mine = ++request;
  const codes = [code, parents[code]].filter((c) => c && c !== "en");
  const dicts = await Promise.all(codes.map(async (c) => (await loaders[c]()).default));
  if (mine !== request) return; // a newer choice was made while this one was loading
  current = code;
  chain = [...dicts, en];
  if (globalThis.document) document.documentElement.lang = code;
  if (save) {
    try {
      localStorage.setItem(STORE, code);
    } catch {
      // storage blocked: the choice lasts until the page is closed
    }
  }
  globalThis.window?.dispatchEvent(new CustomEvent("pw:locale", { detail: code }));
}

export const setLocale = (code) => use(code, true);

export async function initLocale() {
  let saved = null;
  try {
    saved = localStorage.getItem(STORE);
  } catch {
    // storage blocked: start in English
  }
  try {
    await use(LOCALES.some((l) => l.code === saved) ? saved : "en", false);
  } catch (error) {
    console.warn("Could not load the saved language", error);
    await use("en", false);
  }
}
