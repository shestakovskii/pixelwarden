// The last five weeks as squares: the bluer, the more often the contracts were checked. A change of code is red.
import { element, labelled } from "../dom.js";
import { getLocale, t } from "../i18n/i18n.js";
import { dayOf, lastDays } from "./store.js";

/** From how many checks a day gets the next shade. A page open for an hour makes 120. */
const SHADES = [1, 20, 120];

function legendItem(look, key) {
  const item = element("span");
  item.append(element("i", "", { class: look }), labelled(key));
  return item;
}

export function createCalendar(store) {
  const node = element("div", "", { class: "calendar" });
  const grid = element("div", "", { class: "days", role: "img" });
  const legend = element("p", "", { class: "note legend" });
  legend.append(legendItem("shade-3", "history.legend.checked"), legendItem("changed", "history.legend.changed"));
  node.append(grid, legend);

  function render() {
    const day = new Intl.DateTimeFormat(getLocale(), { dateStyle: "medium" });
    const weekday = new Intl.DateTimeFormat(getLocale(), { weekday: "short" });
    const days = lastDays(new Date());
    const count = (date) => store.data.days[dayOf(date)] ?? [0, 0];
    grid.setAttribute("aria-label", t("history.summary", {
      checked: days.filter((date) => count(date)[0]).length,
      changed: days.reduce((sum, date) => sum + count(date)[1], 0),
    }));
    grid.replaceChildren(
      // Five rows of seven, so every column is one day of the week.
      ...days.slice(0, 7).map((date) => element("b", weekday.format(date))),
      ...days.map((date) => {
        const [checks, changes] = count(date);
        const look = changes ? "changed" : `shade-${SHADES.filter((from) => checks >= from).length}`;
        return element("i", date.getDate(), {
          class: look,
          title: t("history.day", { day: day.format(date), checks, changes }),
        });
      }),
    );
  }
  return { node, render };
}
