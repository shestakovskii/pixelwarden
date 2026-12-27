import { $, element } from "../dom.js";
import { applyI18n, t } from "../i18n/i18n.js";
import { PLATE_LIMIT, SLOTS } from "./store.js";

const ROUND = 30_000;
const COLORS = ["#4f5bff", "#8b5cf6", "#c04bd8", "#ff7a4d", "#ffb020", "#14a3a8"];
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

function select(store, slot, values) {
  const label = labelled(`wardrobe.${slot}`, {}, "span");
  const field = element("select");
  field.append(labelled("wardrobe.none", { value: "" }, "option"));
  for (const value of values) {
    field.append(labelled(`wardrobe.${slot}.${value}`, { value }, "option"));
  }
  field.value = store.data.outfit[slot] ?? "";
  field.addEventListener("change", () => store.wear(slot, field.value || null));
  const wrapper = element("label");
  wrapper.append(label, field);
  return wrapper;
}

function wardrobe(store) {
  const section = element("section", "", { class: "wardrobe" });
  section.append(labelled("wardrobe.title", {}, "h3"));

  const colors = element("div", "", {
    class: "swatches",
    role: "group",
    "data-i18n-attr": "aria-label:wardrobe.color",
  });
  colors.append(
    button("wardrobe.auto", () => store.update({ color: null }), {
      "aria-pressed": String(store.data.color === null),
    }),
  );
  for (const [index, color] of COLORS.entries()) {
    const swatch = element("button", "", {
      type: "button",
      class: "swatch",
      "aria-label": `${t("wardrobe.color")} ${index + 1}`,
      "aria-pressed": String(store.data.color === color),
    });
    swatch.style.background = color;
    swatch.addEventListener("click", () => store.update({ color }));
    colors.append(swatch);
  }
  section.append(colors);
  for (const [slot, values] of Object.entries(SLOTS)) section.append(select(store, slot, values));
  section.append(button("profile.reset", () => store.resetWarden(), { class: "quiet" }));
  return section;
}

/** Fills the profile dialog and keeps watching the saved contracts while the page is open. */
export function createProfile({ store, readCode, announce }) {
  const dialog = $("profile");
  const contracts = element("ul", "", { class: "contracts" });
  const wardrobeSlot = element("div");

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
    labelled("profile.contracts", {}, "h3"),
    contracts,
    notifyLabel,
    labelled("profile.notifyHint", { class: "note" }, "p"),
    blocked,
    plateLabel,
    wardrobeSlot,
  );

  function render() {
    const rows = store.data.contracts.map((entry) => contractRow(store, entry));
    contracts.replaceChildren(...(rows.length ? rows : [labelled("profile.empty", {}, "li")]));
    // Rebuilding a list under the keyboard would lose the focus, so it is put back.
    const focused = [...wardrobeSlot.querySelectorAll("button, select")].indexOf(document.activeElement);
    wardrobeSlot.replaceChildren(...(store.data.secret ? [wardrobe(store)] : []));
    if (focused >= 0) wardrobeSlot.querySelectorAll("button, select")[focused]?.focus();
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

  $("profile-open").addEventListener("click", () => dialog.showModal());
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  store.addEventListener("change", render);
  window.addEventListener("pw:locale", render);
  render();
  watchForever();
  return { open: () => dialog.open || dialog.showModal() };
}
