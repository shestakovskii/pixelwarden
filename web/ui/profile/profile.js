import { leaveBeside, showBeside } from "../beside.js";
import { $, button, element, labelled, short } from "../dom.js";
import { applyI18n, getLocale, t } from "../i18n/i18n.js";
import { notify } from "../notices.js";
import { status } from "../status.js";
import { createTabs } from "../tabs.js";
import { createCalendar } from "./calendar.js";
import { PLATE_LIMIT } from "./card.js";
import { dayOf } from "./store.js";
import { keyOfLook, lookNamed } from "./things.js";
import { createTools } from "./tools.js";

const ROUND = 30_000;
const PATIENCE = 20_000; // ms for one answer; after that nobody knows which code runs there
const STATES = { waiting: "info", lost: "info", same: "ok", changed: "bad" };
const EVENT_SIGNS = { watch: "info", change: "bad", accept: "ok", unwatch: "info" };

/** A change stays known when the network is silent, but nobody can say then that the code is still the same. */
function stateOf({ now, accepted, lost }) {
  if (now !== null && now !== accepted) return "changed";
  if (lost) return "lost";
  return now === null ? "waiting" : "same";
}
const inTime = (answer) => {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("timed out")), PATIENCE);
  });
  return Promise.race([answer, late]).finally(() => clearTimeout(timer));
};
const formatted = (date, options) => new Intl.DateTimeFormat(getLocale(), options).format(date);

/** "On duty since 28 December 2026", or nothing for a profile from before that day was kept. */
export function sinceText({ since }) {
  return since ? t("profile.since", { day: formatted(new Date(`${since}T12:00`), { dateStyle: "long" }) }) : "";
}

function contractRow(store, entry) {
  const state = stateOf(entry);
  const row = element("li", "", { class: "watched" });
  row.append(element("code", short(entry.id), { title: entry.id }), status(STATES[state], "", t(`profile.${state}`)));
  if (state === "changed") row.append(button("profile.accept", () => store.accept(entry.id)));
  row.append(button("profile.remove", () => store.unwatch(entry.id), { class: "quiet" }));
  return row;
}

function eventRow({ time, kind, id }) {
  const row = element("tr");
  const what = element("td");
  what.append(status(EVENT_SIGNS[kind], "", t(`history.${kind}`)));
  const contract = element("td");
  contract.append(element("code", short(id), { title: id }));
  row.append(element("td", formatted(time, { dateStyle: "short", timeStyle: "short" })), what, contract);
  return row;
}

/** A card with one big number. */
function countCard(key) {
  const card = element("li", "", { "data-dither": "" });
  const number = element("b", "0");
  card.append(number, labelled(key));
  return { card, number };
}

/** Here he is dressed or shown, so he stands beside the window. The other tabs have the whole page. */
const WITH_HIM = ["wardrobe", "share"];

/**
 * Fills the profile dialog and keeps watching the saved contracts while the page is open.
 * tools: see createTools. onOpen(open): the profile was opened or closed, or shows another tab.
 */
export function createProfile({ store, readCode, tools, onOpen }) {
  const dialog = $("profile");

  // --- Who he is ---
  const portrait = element("canvas", "", { class: "portrait", "aria-hidden": "true", width: 84, height: 84 });
  const name = element("h2");
  const since = element("p", "", { class: "note" });
  const complete = element("p", "", { class: "complete" }); // the name of the whole look he wears
  const words = element("div");
  words.append(labelled("profile.title", { class: "note" }, "p"), name, complete, since);
  const head = element("div", "", { class: "dialog-head" });
  head.append(portrait, words, button("profile.close", () => dialog.close(), { class: "quiet" }));

  // --- Numbers ---
  const watching = countCard("profile.count.watching");
  const changed = countCard("profile.count.changed");
  const checks = countCard("profile.count.checks");
  const cards = element("ul", "", { class: "cards" });
  cards.append(watching.card, changed.card, checks.card);

  // --- Contracts ---
  const contracts = element("ul", "", { class: "contracts" });
  const basis = labelled("profile.basis", { class: "note" }, "p"); // what "same code" means
  const alerts = element("input", "", { type: "checkbox", name: "notify" });
  const blocked = labelled("profile.notifyBlocked", { class: "note" }, "p");
  alerts.checked = store.data.notify;
  const mayNotify = () => "Notification" in window && Notification.permission === "granted";
  let asking = false; // the browser shows its question now
  const tellBlocked = () => {
    blocked.hidden = asking || !alerts.checked || mayNotify();
  };
  alerts.addEventListener("change", async () => {
    asking = alerts.checked && "Notification" in window;
    store.update({ notify: alerts.checked });
    if (asking) await Notification.requestPermission();
    asking = false;
    tellBlocked();
  });
  const alertsLabel = element("label", "", { class: "switch" });
  alertsLabel.append(alerts, labelled("profile.notify"));

  // --- His name, his clothes, the way to others ---
  const plate = element("input", "", { name: "plate", maxlength: PLATE_LIMIT, autocomplete: "off" });
  plate.value = store.data.plate;
  plate.addEventListener("input", () => store.update({ plate: plate.value.trim() }));
  const plateLabel = element("label");
  plateLabel.append(labelled("profile.plate"), plate, labelled("profile.plateHint", { class: "note" }));
  // wardrobe.js fills it once the warden is there.
  const wardrobe = element("section", "", { id: "wardrobe" });
  const share = element("section", "", { id: "share" }); // share.js fills it

  // --- What happened ---
  const calendar = createCalendar(store);
  const events = element("table", "", { class: "events" });
  const eventsBody = element("tbody");
  const columns = element("tr");
  for (const key of ["time", "event", "contract"]) columns.append(labelled(`history.${key}`, { scope: "col" }, "th"));
  const eventsHead = element("thead");
  eventsHead.append(columns);
  events.append(eventsHead, eventsBody);

  // --- The useful things first, his clothes in a tab of their own ---
  const sideBySide = (...sides) => {
    const node = element("div", "", { class: "columns" });
    node.append(...sides.map((parts) => {
      const side = element("section");
      side.append(...parts);
      return side;
    }));
    return node;
  };
  const pages = {
    overview: [
      sideBySide(
        [
          labelled("profile.contracts", {}, "h3"),
          contracts,
          basis,
          alertsLabel,
          labelled("profile.notifyHint", { class: "note" }, "p"),
          blocked,
        ],
        [cards, plateLabel],
      ),
    ],
    tools: [createTools({ ...tools, close: () => leaveBeside(dialog) })],
    history: [sideBySide([labelled("history.title", {}, "h3"), calendar.node], [events])],
    wardrobe: [wardrobe],
    share: [share],
  };
  const panels = Object.entries(pages).map(([page, parts]) => {
    const panel = element("div");
    panel.append(...parts);
    return [page, { panel, key: `profile.tab.${page}` }];
  });
  let sawClothes = false;
  let tabNow = 0;
  const { list, show, tabs } = createTabs(Object.fromEntries(panels), {
    label: "profile.title",
    onShow: (page) => {
      sawClothes ||= page === "wardrobe";
      const at = Object.keys(pages).indexOf(page);
      dialog.style.setProperty("--side", Math.sign(at - tabNow));
      dialog.classList.toggle("is-turning", dialog.open && at !== tabNow);
      tabNow = at;
      dialog.classList.toggle("is-full", !WITH_HIM.includes(page));
      if (dialog.open) onOpen(true);
    },
  });
  list.classList.add("pages");
  tabs.wardrobe.hidden = true;
  dialog.replaceChildren(head, list, ...panels.map(([, { panel }]) => panel), labelled("profile.local", { class: "note local" }, "p"));

  function renderNumbers() {
    const alarms = store.data.contracts.filter((entry) => stateOf(entry) === "changed").length;
    watching.number.textContent = store.data.contracts.length;
    changed.number.textContent = alarms;
    changed.card.classList.toggle("bad", alarms > 0);
    checks.number.textContent = store.data.days[dayOf(new Date())]?.[0] ?? 0;
    calendar.render();
  }

  function render() {
    name.textContent = store.data.plate || "PixelWarden";
    since.textContent = sinceText(store.data);
    const look = lookNamed(store.data.outfit);
    complete.textContent = look ? t("wardrobe.complete", { look: t(keyOfLook(look)) }) : "";
    const rows = store.data.contracts.map((entry) => contractRow(store, entry));
    contracts.replaceChildren(...(rows.length ? rows : [labelled("profile.empty", {}, "li")]));
    basis.hidden = !rows.length;
    alerts.checked = store.data.notify;
    tellBlocked();
    if (document.activeElement !== plate) plate.value = store.data.plate;
    eventsBody.replaceChildren(...store.data.events.map(eventRow));
    events.hidden = !store.data.events.length;
    renderNumbers();
    applyI18n(dialog);
  }

  function openAt(page) {
    show(page);
    if (dialog.open) return;
    dialog.scrollTop = 0;
    showBeside(dialog);
    onOpen(true);
  }
  const open = () => openAt("overview");

  function alertChange(id) {
    const message = ["profile.alert", { contract: short(id) }];
    notify("bad", message, { label: "notice.profile", run: open });
    if (store.data.notify && mayNotify()) {
      new Notification("PixelWarden", { body: t(...message) });
    }
  }

  async function round() {
    const answers = await Promise.all(
      store.data.contracts.map(async ({ id }) => {
        try {
          const { wasmHash } = await inTime(readCode(id));
          if (store.seen(id, wasmHash)) alertChange(id);
          return true;
        } catch (error) {
          console.warn(`${id}: ${error.message}. Trying again next round.`);
          store.unread(id);
          return false;
        }
      }),
    );
    if (answers.includes(true)) store.checked();
  }

  async function watchForever() {
    await round();
    setTimeout(watchForever, ROUND);
  }

  dialog.addEventListener("close", () => {
    if (sawClothes) store.lookedAt(); // what has been seen is not new any more
    sawClothes = false;
    onOpen(false);
  });
  store.addEventListener("change", render);
  store.addEventListener("history", renderNumbers);
  window.addEventListener("pw:locale", render);
  render();
  watchForever();
  return {
    open, portrait, wardrobeTab: tabs.wardrobe,
    get isFull() {
      return dialog.open && dialog.classList.contains("is-full");
    },
  };
}
