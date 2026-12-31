// "Trick it yourself": the visitor plays the thief, and the deployed contract answers.
import { Trial, TRICK_NAMES } from "../../../src/trial.js";
import { parseAmount } from "../../../src/terms.js";
import { $, button, element } from "../dom.js";
import { applyI18n, t } from "../i18n/i18n.js";
import { still } from "../motion.js";
import { stepItem } from "../run-view.js";
import { DECIMALS, plain, tell, trouble, xlm } from "./words.js";

/** openShop: see createShops in src/trial.js. onStep(step): the ledger has confirmed one more. */
export function createTricksView({ session, openShop, onStep }) {
  let trial = null;
  let run = null; // { steps, note, failed, running } of the trick that was chosen last
  let owner = null; // whose tricks these are
  const count = { refused: 0, kept: 0n, lost: 0n };
  const form = $("attack");

  /** What became of the money, in one line. Nothing yet: null. */
  function outcome() {
    const last = run?.steps.at(-1);
    if (!last) return null;
    if (last.reason) return { state: "held", title: "trick.held", text: `refusal.${last.reason}` };
    if (last.id === "swept") return { state: "open", title: "trick.lost", text: "trick.lost.why" };
    if (last.id === "arrived") return { state: "ok", title: "trick.arrived", text: "trick.arrived.why" };
    return null;
  }

  /** Another wallet begins with nothing. */
  function follow() {
    const address = session.payer?.address ?? null;
    if (address === owner) return;
    owner = address;
    trial = run = null;
    Object.assign(count, { refused: 0, kept: 0n, lost: 0n });
    for (const node of $("tricks").children) node.setAttribute("aria-pressed", "false");
  }

  function render() {
    follow();
    const off = session.busy || !session.payer;
    for (const node of [...$("tricks").children, form.querySelector("button")]) node.disabled = off;
    $("trick").classList.toggle("is-running", Boolean(run?.running));

    const total = [
      ["refused", String(count.refused), count.refused && "kept"],
      ["kept", xlm(count.kept), count.kept && "kept"],
      ["lost", xlm(count.lost), count.lost && "gone"],
    ];
    $("tally").replaceChildren(...total.map(([name, value, look]) => {
      const item = element("li", "", { class: look || "" });
      item.append(element("b", value), element("span", t(`trick.count.${name}`)));
      return item;
    }));

    const answer = outcome();
    $("outcome").hidden = !answer;
    if (answer) {
      $("outcome").dataset.state = answer.state;
      $("outcome").replaceChildren(element("b", t(answer.title)), element("span", t(answer.text)));
    }
    $("trick-steps").replaceChildren(...(run?.steps ?? []).map((step) => stepItem("trick.step", { ...step, amount: plain(step.amount ?? 0n) })));
    tell($("trick-note"), run?.note ?? ["trick.idle"], run?.tx);
    $("trick-note").classList.toggle("shimmer", Boolean(run?.running));
    $("trick-note").classList.toggle("error", Boolean(run?.failed));
  }

  /** play(trial): an async generator of steps. */
  async function start(name, play) {
    if (session.busy) return;
    for (const node of $("tricks").children) node.setAttribute("aria-pressed", String(node.dataset.trick === name));
    if (trial?.payer !== session.payer) trial = new Trial({ payer: session.payer, openShop });
    run = { steps: [], note: ["trick.preparing"], running: true, failed: false };
    // Whoever attacks from the form below sees the answer too.
    if ($("tally").getBoundingClientRect().top < document.querySelector(".top").offsetHeight) {
      $("trick").scrollIntoView({ behavior: still.matches ? "instant" : "smooth" });
    }
    try {
      await session.run(async () => {
        for await (const step of play(trial)) {
          run.steps.push(step);
          run.note = ["trick.live"];
          if (step.reason && step.reason !== "NotEnough") count.refused++; // that one is not the work of PixelWarden
          count.kept += step.kept ?? 0n;
          count.lost += step.lost ?? 0n;
          render();
          onStep(step);
        }
        // Still inside: when this ends, the dashboard looks at every contract of the history.
        const { reason, tx } = run.steps.at(-1);
        session.note({ did: reason ? "trickHeld" : "trickPassed", trick: name, target: trial.shop.address, tx, ...(reason && { reason }) });
      });
      run.note = ["trick.done"];
    } catch (error) {
      run.note = error.reason === "NotEnough" ? ["refusal.NotEnough"] : trouble(error);
      run.tx = error.tx;
      run.failed = true;
      trial = null; // whatever state that shop is in, the next trick begins with a new one
    } finally {
      run.running = false;
      render();
    }
  }

  for (const name of TRICK_NAMES) {
    $("tricks").append(button(`trick.name.${name}`, () => start(name, (prepared) => prepared.play(name)), { "data-trick": name, "aria-pressed": "false" }));
  }
  applyI18n($("tricks"));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const { amount, swap } = form.elements;
    const units = parseAmount(amount.value, DECIMALS);
    const isGood = units !== null && units > 0n;
    $("attack-error").textContent = isGood ? "" : t("pay.badAmount");
    amount.setAttribute("aria-invalid", String(!isGood));
    if (!isGood) return amount.focus();
    start("own", (prepared) => prepared.attack(units, { swap: swap.checked }));
  });
  form.addEventListener("input", () => {
    $("attack-error").textContent = "";
    form.elements.amount.removeAttribute("aria-invalid");
  });

  session.addEventListener("change", render);
  window.addEventListener("pw:locale", render);
  render();
}
