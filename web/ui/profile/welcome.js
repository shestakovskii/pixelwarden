// Setting up the warden: a name, clothes, the first contract. Every step may stay empty, nothing leaves the browser.
import { StrKey } from "@stellar/stellar-sdk";
import examples from "../../examples.json";
import { addDither } from "../dither.js";
import { $, button, element, labelled, short } from "../dom.js";
import { applyI18n, t } from "../i18n/i18n.js";
import { sinceText } from "./profile.js";
import { PLATE_LIMIT, SLOTS } from "./store.js";

const LOOKS = {
  night: { hat: "beanie", scarf: "knit" },
  street: { hat: "cap", earrings: "hoops" },
  evening: { hat: "tophat", glasses: "round", suit: "tuxedo" },
  space: { glasses: "visor", suit: "space" },
};
const whole = (look) => Object.fromEntries(Object.keys(SLOTS).map((slot) => [slot, look[slot] ?? null]));
const picture = () => element("canvas", "", { class: "portrait", "aria-hidden": "true", width: 84, height: 84 });

/** onOpen(open): the dialog was opened or closed. */
export function createWelcome({ store, readCode, openProfile, onOpen }) {
  const dialog = $("welcome");
  let warden = null;
  let step = 0;
  let problem = null; // the arguments of t()

  // --- 1. The name ---
  const plate = element("input", "", { name: "plate", maxlength: PLATE_LIMIT, autocomplete: "off" });
  plate.addEventListener("input", () => store.update({ plate: plate.value.trim() }));
  const plateLabel = element("label");
  plateLabel.append(labelled("profile.plate"), plate, labelled("profile.plateHint", { class: "note" }));

  // --- 2. The clothes ---
  const looks = Object.entries(LOOKS).map(([name, look]) => {
    const outfit = whole(look);
    const wears = () => Object.keys(outfit).every((slot) => store.data.outfit[slot] === outfit[slot]);
    const canvas = picture();
    const choice = button(`welcome.look.${name}`, () => store.update({ outfit: wears() ? whole({}) : { ...outfit } }), {
      "data-look": name,
    });
    const item = element("li");
    item.append(canvas, choice);
    return { item, choice, canvas, outfit, wears };
  });
  const looksList = element("ul", "", { class: "looks" });
  looksList.append(...looks.map(({ item }) => item));

  // --- 3. The contract ---
  const contract = element("input", "", {
    name: "contract", placeholder: "C...", spellcheck: "false", autocomplete: "off", autocapitalize: "off",
    "aria-describedby": "welcome-problem",
  });
  const contractLabel = element("label");
  contractLabel.append(labelled("check.contract"), contract);
  const example = button("welcome.example", () => {
    contract.value = examples.reapproved.contractId;
    contract.focus();
  }, { class: "quiet" });
  const error = element("p", "", { class: "error", id: "welcome-problem", role: "alert" });
  const reading = labelled("check.reading", { class: "shimmer", role: "status" }, "p");
  reading.hidden = true;

  // --- 4. He is on duty ---
  const portrait = picture();
  const name = element("b");
  const since = element("span", "", { class: "note" });
  const guards = element("span");
  const facts = element("div");
  facts.append(name, since, guards);
  const card = element("div", "", { class: "duty", "data-dither": "" });
  card.append(portrait, facts);
  addDither(card);

  const steps = [
    { title: "welcome.name.title", text: "welcome.name.text", parts: [plateLabel], focus: plate },
    { title: "welcome.look.title", text: "welcome.look.text", parts: [looksList], focus: looks[0].choice },
    { title: "welcome.contract.title", text: "welcome.contract.text", parts: [contractLabel, example, reading, error], focus: contract },
    { title: "welcome.done.title", text: "welcome.done.text", parts: [card] },
  ];
  const last = steps.length - 1;

  // --- The frame around the steps ---
  const place = element("p", "", { class: "steps-done" });
  const squares = steps.slice(0, last).map(() => element("i"));
  const count = element("span", "", { class: "note" });
  place.append(...squares, count);
  const title = element("h2", "", { id: "welcome-title", tabindex: "-1", "aria-live": "polite" });
  const lead = element("p");
  const body = element("div", "", { class: "step" });
  const back = button("welcome.back", () => go(step - 1), { class: "quiet" });
  const next = labelled("welcome.next", { type: "submit" }, "button");
  const profile = button("notice.profile", () => {
    dialog.close();
    openProfile();
  }, { class: "quiet" });
  const foot = element("div", "", { class: "submit" });
  foot.append(next, back, profile);
  const form = element("form", "", { novalidate: "" });
  form.append(body, foot);
  const head = element("div", "", { class: "dialog-head" });
  const later = button("welcome.later", () => dialog.close(), { class: "quiet" });
  head.append(place, later);
  dialog.replaceChildren(head, title, lead, form, labelled("profile.local", { class: "note local" }, "p"));

  function render() {
    const { title: titleKey, text, parts } = steps[step];
    const done = step === last;
    squares.forEach((square, i) => square.classList.toggle("on", i <= step));
    count.textContent = done ? "" : t("welcome.step", { step: step + 1, of: last });
    title.dataset.i18n = titleKey;
    lead.dataset.i18n = text;
    if (body.firstChild !== parts[0]) body.replaceChildren(...parts);
    next.dataset.i18n = done ? "welcome.close" : "welcome.next";
    back.hidden = step === 0 || done;
    later.hidden = done;
    profile.hidden = !done;
    error.textContent = problem ? t(...problem) : "";
    if (document.activeElement !== plate) plate.value = store.data.plate;

    name.textContent = store.data.plate || "PixelWarden";
    since.textContent = sinceText(store.data);
    guards.textContent = store.data.contracts.length
      ? t("welcome.guards", { contract: short(store.data.contracts.at(-1).id) })
      : t("welcome.guardsNothing");
    for (const { choice, wears } of looks) choice.setAttribute("aria-pressed", String(wears()));
    warden?.drawPortrait(portrait);
    applyI18n(dialog);
  }

  function go(to) {
    step = to;
    problem = null;
    if (step === last) store.start();
    render();
    (steps[step].focus ?? title).focus();
    dialog.scrollTop = 0;
  }

  /** False when the address was refused. An empty one is fine: he starts without a contract. */
  async function addContract() {
    const id = contract.value.trim();
    if (!id) return true;
    if (!StrKey.isValidContract(id)) problem = ["check.badContract"];
    else {
      try {
        const { wasmHash } = await readCode(id);
        if (!dialog.open) return false; // left while the ledger was read
        if (wasmHash) store.watch(id, wasmHash);
        else problem = ["passport.kind.asset"];
      } catch (reason) {
        problem = ["check.failed", { reason: reason.message }];
      }
    }
    return !problem;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (step === last) return dialog.close();
    if (steps[step].focus !== contract) return go(step + 1);
    problem = null;
    render();
    const busy = (now) => {
      next.disabled = back.disabled = now;
      reading.hidden = !now;
    };
    busy(true);
    const good = await addContract();
    busy(false);
    if (!dialog.open) return;
    if (good) return go(last);
    render();
    contract.focus();
  });
  dialog.addEventListener("close", () => {
    store.start();
    onOpen(false);
  });
  store.addEventListener("change", render);
  window.addEventListener("pw:locale", render);
  render();

  function paint() {
    for (const { canvas, outfit } of looks) warden?.drawPortrait(canvas, outfit);
    warden?.drawPortrait(portrait);
  }
  window.addEventListener("pw:theme", paint);

  return {
    open() {
      dialog.showModal();
      go(0);
      onOpen(true);
    },
    /** He is loaded last; until then the pictures of him are empty. */
    setWarden(created) {
      warden = created;
      paint();
    },
  };
}
