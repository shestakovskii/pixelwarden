// The first part of the page "Wallet": registering one, and what belongs to the wallet itself.
import { parseAmount } from "../../../src/terms.js";
import { $, short } from "../dom.js";
import { t } from "../i18n/i18n.js";
import { explorerLink } from "../run-view.js";
import { WALLETS, connect } from "./own-wallet.js";
import { DECIMALS, plain, trouble } from "./words.js";

const SURE = 5000; // ms the second press may take
const STAGES = ["wallet", "limits", "ready"];

/** Without a wallet a page shows what it is for, but nothing on it can be used. */
function lock(section, isLocked) {
  section.classList.toggle("is-locked", isLocked);
  for (const part of section.querySelectorAll(":scope > :not(.mark, h2, .need)")) part.inert = isLocked;
}

/** session: see session.js. press: see signing.js. */
export function createWalletView({ session, press }) {
  const who = $("register");
  const limits = $("register-limits");
  let note = null; // the arguments of t()
  let failed = false;
  let waits = false; // a wallet is being made, connected or filled
  let sure = 0; // the timer of the second press
  let changes = false; // the limits of a registered wallet are open
  let name = ""; // what the visitor calls the wallet that is being registered

  const kindOf = () => who.elements.kind.value;
  /** The next step is shorter or longer, so its heading may lie above the window. */
  const toTop = () => $("wallet").scrollIntoView({ block: "start" });

  function render() {
    const { payer, kind, balance, card } = session;
    const isPractice = kind === "practice";
    const stage = !payer ? "wallet" : !card || changes ? "limits" : "ready";
    who.hidden = stage !== "wallet";
    limits.hidden = stage !== "limits";
    $("dashboard").hidden = stage !== "ready";
    $("wallet-stages").hidden = Boolean(card);
    $("wallet-lead").hidden = Boolean(card);
    [...$("wallet-stages").children].forEach((item, i) => {
      item.classList.toggle("done", i < STAGES.indexOf(stage));
      if (STAGES[i] === stage) item.setAttribute("aria-current", "step");
      else item.removeAttribute("aria-current");
    });
    $("wallet-title").textContent = card ? card.name || t("wallet.name.usual") : t(stage === "limits" ? "wallet.limits" : "wallet.title");
    for (const section of document.querySelectorAll("[data-needs-wallet]")) lock(section, !card);
    for (const button of document.querySelectorAll("#wallet :is(form, #wallet-details) button")) button.disabled = waits || session.busy;
    $("register-kind-note").textContent = t(kindOf() === "practice" ? "wallet.practice.text" : `wallet.${kindOf()}.text`);
    $("register-back").textContent = t(card ? "wallet.cancel" : isPractice ? "wallet.forget" : "wallet.leave");
    $("wallet-note").textContent = note ? t(...note) : "";
    $("wallet-note").classList.toggle("error", failed);
    $("wallet-note").classList.toggle("shimmer", waits);
    if (!payer) return;
    $("wallet-kind").textContent = isPractice ? t("wallet.kind.practice") : t("wallet.kind.own", { name: WALLETS[kind] });
    $("wallet-address").textContent = payer.address;
    $("wallet-explorer").replaceChildren(explorerLink(short(payer.address), `account/${payer.address}`));
    $("wallet-fill").hidden = balance !== null;
    $("wallet-warning").hidden = !isPractice;
    $("wallet-leave").textContent = t(isPractice ? (sure ? "wallet.sure" : "wallet.forget") : "wallet.leave");
    const own = [card?.perPayment && t("dash.once", { once: plain(card.perPayment) }), card?.perDay && t("dash.day", { day: plain(card.perDay) })].filter(Boolean);
    $("wallet-limits").textContent = own.length ? own.join(", ") : t("dash.noLimits");
  }

  /** What the visitor waits for, and what is said when it goes wrong. */
  async function wait(words, work) {
    if (waits || session.busy) return;
    [note, failed, waits] = [words, false, true];
    render();
    try {
      await work();
      note = null;
    } catch (error) {
      note = trouble(error);
      failed = true;
    } finally {
      waits = false;
      render();
    }
  }

  /** What was written for this wallet says nothing about the next one. */
  function letGo() {
    limits.reset();
    clearWrong();
    note = null;
    failed = changes = false;
    session.leave();
  }

  who.addEventListener("submit", (event) => {
    event.preventDefault();
    const kind = kindOf();
    name = who.elements.name.value.trim();
    const title = WALLETS[kind];
    wait(title ? ["wallet.connecting", { name: title }] : ["wallet.making"], async () => {
      if (title) session.use(kind, await connect(kind, { press }));
      else await session.make();
      const { card } = session; // it may have been registered here before
      if (card && name) session.register({ ...card, name });
      toTop();
      await session.refresh();
    });
  });
  who.addEventListener("change", render);

  /** Empty: null, no such limit. Not an amount: undefined, and it says so. */
  function amountOf(field) {
    const text = field.value.trim();
    const units = text ? parseAmount(text, DECIMALS) : null;
    const isGood = !text || (units !== null && units > 0n);
    field.setAttribute("aria-invalid", String(!isGood));
    if (isGood) return units;
    $("register-error").textContent = t("pay.badAmount");
    field.focus();
    return undefined;
  }
  function register(perPayment, perDay) {
    changes = false;
    session.register({ name: session.card?.name ?? name, perPayment, perDay });
    toTop();
  }
  limits.addEventListener("submit", (event) => {
    event.preventDefault();
    $("register-error").textContent = "";
    const [once, day] = [amountOf(limits.elements.perPayment), amountOf(limits.elements.perDay)];
    if (once !== undefined && day !== undefined) register(once, day);
  });
  function clearWrong() {
    $("register-error").textContent = "";
    for (const field of limits.querySelectorAll("input")) field.removeAttribute("aria-invalid");
  }
  limits.addEventListener("input", clearWrong);
  $("register-none").addEventListener("click", () => register(null, null));
  $("register-back").addEventListener("click", () => {
    if (!session.card) return letGo(); // it was made a moment ago and holds play money at most
    changes = false;
    clearWrong();
    render();
  });
  $("wallet-change").addEventListener("click", () => {
    changes = true;
    clearWrong();
    const { perPayment, perDay } = session.card;
    limits.elements.perPayment.value = perPayment ? plain(perPayment) : "";
    limits.elements.perDay.value = perDay ? plain(perDay) : "";
    render();
    limits.elements.perPayment.focus();
  });

  $("wallet-fill").addEventListener("click", () => wait(["wallet.filling"], async () => {
    await session.testnet.fund(session.payer.address);
    await session.refresh();
  }));
  $("wallet-leave").addEventListener("click", () => {
    const isSure = Boolean(sure);
    clearTimeout(sure);
    sure = 0;
    // The key of the practice wallet is nowhere else, so one press is not enough.
    if (session.kind === "practice" && !isSure) {
      sure = setTimeout(() => {
        sure = 0;
        render();
      }, SURE);
      render();
      return;
    }
    who.reset();
    letGo();
  });

  session.addEventListener("change", render);
  window.addEventListener("pw:locale", render);
  render();
}
