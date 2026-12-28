// A row of tabs and what they show. Arrows, Home and End move along the row.
import { element, labelled } from "./dom.js";

/**
 * entries: name -> { panel, key }, key is the text of the tab. label: the key of what the whole row is called.
 * A tab with the attribute `hidden` is not there yet: the arrows pass it by. onShow(name) is told after each change.
 */
export function createTabs(entries, { label, onShow = () => {} }) {
  const list = element("div", "", { role: "tablist", class: "tabs", "data-i18n-attr": `aria-label:${label}` });
  const all = Object.entries(entries).map(([name, { panel, key }]) => {
    const tab = labelled(key, { type: "button", role: "tab", id: `tab-${name}`, "aria-controls": `panel-${name}` }, "button");
    panel.id = `panel-${name}`;
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
    tab.addEventListener("click", () => show(name));
    list.append(tab);
    return { name, tab, panel };
  });

  function show(name) {
    for (const entry of all) {
      const now = entry.name === name;
      entry.tab.setAttribute("aria-selected", String(now));
      entry.tab.tabIndex = now ? 0 : -1;
      entry.panel.hidden = !now;
    }
    onShow(name);
  }

  list.addEventListener("keydown", (event) => {
    const there = all.filter(({ tab }) => !tab.hidden);
    const at = there.findIndex(({ tab }) => tab === document.activeElement);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: there.length - 1 }[event.key];
    if (at < 0 || to === undefined) return;
    event.preventDefault(); // Home and End would scroll the dialog too
    const { name, tab } = there.at(to % there.length);
    show(name);
    tab.focus();
  });

  show(all[0].name);
  return { list, show, tabs: Object.fromEntries(all.map(({ name, tab }) => [name, tab])) };
}
