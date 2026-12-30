// The first part of the page "Free trial": a practice wallet, or the visitor's own.
import { $, element, short } from "../dom.js";
import { t } from "../i18n/i18n.js";
import { explorerLink } from "../run-view.js";
import { WALLETS, connect } from "./own-wallet.js";
import { trouble, xlm } from "./words.js";

const SURE = 5000; // ms the second press may take

/** session: see session.js. press: see signing.js. */
export function createWalletView({ session, press }) {
  let note = null; // the arguments of t()
  let failed = false;
  let waits = false; // a wallet is being made, connected or filled
  let sure = 0; // the timer of the second press

  function render() {
    const { payer, kind, balance } = session;
    const isPractice = kind === "practice";
    $("wallet-none").hidden = Boolean(payer);
    $("wallet-have").hidden = !payer;
    for (const button of document.querySelectorAll("#wallet button")) button.disabled = waits || session.busy;
    $("wallet-note").textContent = note ? t(...note) : "";
    $("wallet-note").classList.toggle("error", failed);
    $("wallet-note").classList.toggle("shimmer", waits);
    if (!payer) return;
    $("wallet-kind").textContent = isPractice ? t("wallet.kind.practice") : t("wallet.kind.own", { name: WALLETS[kind] });
    $("wallet-address").textContent = payer.address;
    $("wallet-explorer").replaceChildren(explorerLink(short(payer.address), `account/${payer.address}`));
    $("wallet-balance").textContent = balance === null ? t("wallet.empty") : balance === undefined ? "..." : xlm(balance);
    $("wallet-fill").hidden = balance !== null;
    $("wallet-warning").hidden = !isPractice;
    $("wallet-leave").textContent = t(isPractice ? (sure ? "wallet.sure" : "wallet.forget") : "wallet.leave");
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

  $("wallet-make").addEventListener("click", () => wait(["wallet.making"], async () => {
    await session.make();
    await session.refresh();
  }));
  $("wallet-fill").addEventListener("click", () => wait(["wallet.filling"], async () => {
    await session.testnet.fund(session.payer.address);
    await session.refresh();
  }));
  for (const [name, title] of Object.entries(WALLETS)) {
    const button = element("button", title, { type: "button" });
    button.addEventListener("click", () => wait(["wallet.connecting", { name: title }], async () => {
      session.use(name, await connect(name, { press }));
      await session.refresh();
    }));
    $("wallet-own").append(button);
  }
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
    session.leave();
  });

  session.addEventListener("change", render);
  window.addEventListener("pw:locale", render);
  render();
}
