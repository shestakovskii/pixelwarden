// The field where a country is chosen: type a part of its name, or walk through the list. Nothing else can be written there.
import { element, flagOf, labelled } from "../dom.js";
import { getLocale } from "../i18n/i18n.js";
import { cleanCountry, findCountries, nameOfCountry } from "./countries.js";

/** onChoose(code or ""): another country was chosen. */
export function createCountry(onChoose) {
  const input = element("input", "", {
    id: "country", name: "country", autocomplete: "off", role: "combobox", "aria-autocomplete": "list", "aria-expanded": "false",
    "aria-controls": "country-list", "data-i18n-attr": "placeholder:country.find",
  });
  const flag = element("span", "", { class: "country-flag" });
  const list = element("ul", "", { id: "country-list", role: "listbox", "data-i18n-attr": "aria-label:share.country" });
  const none = labelled("country.none", { class: "note", role: "status" }, "p");
  const field = element("div", "", { class: "country-field" });
  field.append(flag, input);
  const node = element("div", "", { class: "country" });
  node.append(labelled("share.country", { for: "country" }, "label"), field, list, none);
  list.hidden = none.hidden = true;

  let chosen = "";
  let shown = []; // the countries of the list now
  let at = -1; // the one the arrow keys are on
  let flagUrl = null; // from flags.js

  async function withFlags() {
    if (flagUrl) return;
    try {
      ({ flagUrl } = await import("./flags.js"));
    } catch (error) {
      console.warn(`No flags: ${error.message}`); // the names are enough
    }
  }
  const pictureOf = (code) => (flagUrl ? flagOf(flagUrl(code)) : element("span", "", { class: "flag" }));

  /** The field says what is chosen, whatever was typed there. */
  function rest() {
    input.value = nameOfCountry(chosen, getLocale());
    flag.replaceChildren(...(chosen ? [pictureOf(chosen)] : []));
    node.classList.toggle("has-flag", Boolean(chosen));
  }
  function show(code) {
    chosen = code;
    if (document.activeElement === input) return;
    rest();
    if (code && !flagUrl) withFlags().then(rest);
  }
  const isOpen = () => !list.hidden;
  function goTo(next) {
    list.children[at]?.classList.remove("is-at");
    list.children[at]?.setAttribute("aria-selected", "false");
    at = next;
    const option = list.children[at];
    option?.classList.add("is-at");
    option?.setAttribute("aria-selected", "true");
    option?.scrollIntoView({ block: "nearest" });
    if (option) input.setAttribute("aria-activedescendant", option.id);
    else input.removeAttribute("aria-activedescendant");
  }
  function close() {
    list.hidden = none.hidden = true;
    input.setAttribute("aria-expanded", "false");
    goTo(-1);
  }
  function choose(code) {
    const other = code !== chosen;
    chosen = code;
    rest();
    close();
    if (other) onChoose(code);
  }
  async function open(words = "") {
    await withFlags();
    if (document.activeElement !== input) return; // left meanwhile
    shown = findCountries(words, getLocale());
    list.replaceChildren(...shown.map(({ code, name }) => {
      const option = element("li", "", { id: `country-${code}`, role: "option", "aria-selected": "false", class: code === chosen ? "is-chosen" : "" });
      option.append(pictureOf(code), element("span", name));
      option.addEventListener("click", () => choose(code));
      return option;
    }));
    list.hidden = !shown.length;
    none.hidden = Boolean(shown.length);
    input.setAttribute("aria-expanded", String(isOpen()));
    at = -1;
    goTo(words ? 0 : shown.findIndex(({ code }) => code === chosen));
  }

  list.addEventListener("mousedown", (event) => event.preventDefault()); // the field keeps the focus
  input.addEventListener("click", () => {
    if (isOpen()) return;
    input.select();
    open();
  });
  input.addEventListener("input", () => {
    node.classList.remove("has-flag"); // that was the flag of the name before
    flag.replaceChildren();
    open(input.value);
  });
  input.addEventListener("keydown", (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) {
      event.preventDefault();
      if (!isOpen()) open();
      else goTo((Math.max(at, step > 0 ? -1 : 0) + step + shown.length) % shown.length);
    } else if (event.key === "Enter" && isOpen()) {
      event.preventDefault();
      if (shown[at]) choose(shown[at].code);
    } else if (event.key === "Escape" && (isOpen() || !none.hidden)) {
      event.preventDefault(); // only the list goes, the window stays
      rest();
      close();
    }
  });
  // An empty field means no country, a whole name that country; anything else that was not chosen is not kept.
  input.addEventListener("blur", () => {
    choose(input.value.trim() ? cleanCountry(input.value) || chosen : "");
  });
  return { node, show };
}
