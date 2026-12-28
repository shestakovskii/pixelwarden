import { $, element } from "../dom.js";
import { applyI18n, t } from "../i18n/i18n.js";
import { PLATE_LIMIT } from "./store.js";

const ROUND = 30_000;
const short = (id) => `${id.slice(0, 6)}…${id.slice(-6)}`;

function labelled(key, attributes = {}, tag = "span") {
  return element(tag, "", { "data-i18n": key, ...attributes });
}

function button(key, onClick, attributes = {}) {
  const node = labelled(key, { type: "button", ...attributes }, "button");
  node.addEventListener("click", onClick);
  return node;
}

function contractRow(store, entry) {
  const state = entry.now === null ? "waiting" : entry.now === entry.accepted ? "same" : "changed";
  const row = element("li", "", { class: `watched ${state}` });
  row.append(element("code", short(entry.id), { title: entry.id }));
  row.append(labelled(`profile.${state}`, { class: "state" }));
  if (state === "changed") row.append(button("profile.accept", () => store.accept(entry.id)));
  row.append(button("profile.remove", () => store.unwatch(entry.id), { class: "quiet" }));
  return row;
}

/**
 * Fills the profile dialog and keeps watching the saved contracts while the page is open.
 * onOpen(open): the profile was opened or closed.
 */
export function createProfile({ store, readCode, announce, onOpen }) {
  const dialog = $("profile");
  const contracts = element("ul", "", { class: "contracts" });
  // wardrobe.js fills the list once the warden is there.
  const wardrobe = element("section", "", { id: "wardrobe" });
  wardrobe.hidden = true;
  wardrobe.append(
    labelled("wardrobe.title", {}, "h3"),
    element("ul"),
    button("profile.reset", () => store.resetWarden(), { class: "quiet" }),
  );

  const plate = element("input", "", { name: "plate", maxlength: PLATE_LIMIT, autocomplete: "off" });
  plate.value = store.data.plate;
  plate.addEventListener("input", () => store.update({ plate: plate.value.trim() }));
  const plateLabel = element("label");
  plateLabel.append(labelled("profile.plate"), plate, labelled("profile.plateHint", { class: "note" }));

  const notify = element("input", "", { type: "checkbox", name: "notify" });
  const blocked = labelled("profile.notifyBlocked", { class: "note" }, "p");
  notify.checked = store.data.notify;
  blocked.hidden = true;
  notify.addEventListener("change", async () => {
    store.update({ notify: notify.checked });
    const permission = !notify.checked
      ? "granted"
      : "Notification" in window
        ? await Notification.requestPermission()
        : "denied";
    blocked.hidden = permission === "granted";
  });
  const notifyLabel = element("label", "", { class: "switch" });
  notifyLabel.append(notify, labelled("profile.notify"));

  const head = element("div", "", { class: "dialog-head" });
  head.append(
    labelled("profile.title", {}, "h2"),
    button("profile.close", () => dialog.close(), { class: "quiet" }),
  );
  dialog.replaceChildren(
    head,
    labelled("profile.local", { class: "note" }, "p"),
    plateLabel,
    wardrobe,
    labelled("profile.contracts", {}, "h3"),
    contracts,
    notifyLabel,
    labelled("profile.notifyHint", { class: "note" }, "p"),
    blocked,
  );

  function render() {
    const rows = store.data.contracts.map((entry) => contractRow(store, entry));
    contracts.replaceChildren(...(rows.length ? rows : [labelled("profile.empty", {}, "li")]));
    if (document.activeElement !== plate) plate.value = store.data.plate;
    applyI18n(dialog);
  }

  function alertChange(id) {
    const message = t("profile.alert", { contract: short(id) });
    announce(message);
    if (store.data.notify && "Notification" in window && Notification.permission === "granted") {
      new Notification("PixelWarden", { body: message });
    }
  }

  async function round() {
    await Promise.all(
      store.data.contracts.map(async ({ id }) => {
        try {
          const { wasmHash } = await readCode(id);
          if (store.seen(id, wasmHash)) alertChange(id);
        } catch (error) {
          console.warn(`${id}: ${error.message}. Trying again next round.`);
        }
      }),
    );
  }

  async function watchForever() {
    await round();
    setTimeout(watchForever, ROUND);
  }

  $("profile-open").addEventListener("click", () => {
    dialog.showModal();
    onOpen(true);
  });
  dialog.addEventListener("close", () => onOpen(false));
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  store.addEventListener("change", render);
  window.addEventListener("pw:locale", render);
  render();
  watchForever();
}
