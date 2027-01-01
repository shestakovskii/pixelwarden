// The part "Pay" of the page "Wallet": any contract of testnet, paid through PixelWarden.
import { XLM, isContract } from "../../../src/payer.js";
import { tripwireErrorName } from "../../../src/network.js";
import { parseAmount, readTerms } from "../../../src/terms.js";
import { $, element, short } from "../dom.js";
import { t } from "../i18n/i18n.js";
import { explorerLink } from "../run-view.js";
import { status } from "../status.js";
import { WalletError } from "./own-wallet.js";
import { DECIMALS, plain, say, tell, trouble } from "./words.js";

const STATUS = {
  NotApproved: { look: "", sign: "info", word: "status.notApproved" },
  Unchanged: { look: "ok", sign: "ok", word: "status.same" },
  NextAccepted: { look: "ok", sign: "ok", word: "status.next" },
  Changed: { look: "tripped", sign: "bad", word: "status.changed" },
};

/**
 * openShop: gives a demo shop to pay. onOutcome(good, verdict): the contract has let something through, or refused it.
 * verdict: { reason, limited }, of a payment and of everything that was refused.
 */
export function createPayView({ session, openShop, onOutcome }) {
  const find = $("find");
  const limits = $("limits-form");
  const pay = $("pay-form");
  let target = null; // the contract that was looked at
  let seen = null; // { wasmHash, status, limits } of it
  let owner = null; // the wallet all of this is about
  let isWarned = false; // that the end time of the old limits is over, so new ones would have none
  let note = null; // { words, failed, running }
  let answer = null; // { ok, words } of what was done last

  /** The limits of the registration, for a contract that has none yet. */
  function ownLimits() {
    const { perPayment, perDay } = session.card ?? {};
    return !seen.limits && (perPayment || perDay) ? { perPayment, perDay } : null;
  }

  const limitTexts = ({ token, perPayment, perDay, spent, until }) => [
    perPayment && t("passport.limit.payment", { amount: perPayment }),
    perDay && t("passport.limit.day", { amount: perDay, spent }),
    until && t("passport.limit.until", { day: until }),
    t("passport.limit.token", { token }),
  ].filter(Boolean).join(" ");

  function historyItem({ time, did, target: address, tx, amount, reason, trick }) {
    const item = element("li");
    const name = trick === "own" ? t("trick.own.title") : t(`trick.name.${trick}`);
    const words = t(`pay.did.${did}`, { amount: amount ?? "", reason: reason ?? "", trick: name });
    item.append(element("span", new Date(time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })), " ", element("b", words), " ");
    item.append(explorerLink(short(address), `contract/${address}`));
    if (tx) item.append(" ", explorerLink(t("story.transaction"), `tx/${tx}`));
    return item;
  }

  function render() {
    const { payer, busy, history } = session;
    if ((payer?.address ?? null) !== owner) { // another wallet has other approvals
      owner = payer?.address ?? null;
      target = seen = answer = note = null;
      isWarned = false;
    }
    for (const button of document.querySelectorAll("#pay button")) button.disabled = busy || !payer;
    $("pay").classList.toggle("is-running", Boolean(note?.running));
    tell($("pay-note"), note?.words, note?.tx);
    $("pay-note").classList.toggle("shimmer", Boolean(note?.running));
    $("pay-note").classList.toggle("error", Boolean(note?.failed));
    $("pay-outcome").hidden = !answer;
    if (answer) $("pay-outcome").dataset.state = answer.ok ? "ok" : "held";
    say($("pay-outcome"), ...(answer?.words ?? []).map((words, i) => element(i ? "span" : "b", t(...words))));

    $("target").hidden = !seen;
    $("pay-way").hidden = Boolean(seen || note || answer);
    if (seen) {
      const { look, sign, word } = STATUS[seen.status];
      $("target").className = look;
      $("target-title").textContent = t(`pay.status.${seen.status}`);
      $("target-status").replaceChildren(status(sign, "", t(word)));
      $("target-address").replaceChildren(explorerLink(target, `contract/${target}`));
      $("target-code").textContent = seen.wasmHash;
      $("target-limits").textContent = seen.limits ? limitTexts(seen.limits) : t("pay.limits.none");
      const isApproved = ["Unchanged", "NextAccepted"].includes(seen.status);
      $("approve-box").hidden = isApproved;
      const own = isApproved ? null : ownLimits();
      const amounts = own && [own.perPayment && t("dash.once", { once: plain(own.perPayment) }), own.perDay && t("dash.day", { day: plain(own.perDay) })];
      $("approve-limits").textContent = own ? t("pay.approve.limits", { limits: amounts.filter(Boolean).join(", ") }) : "";
      $("limits-lift").hidden = !seen.limits;
      pay.hidden = !isApproved;
    }
    $("history").hidden = !history.length;
    $("history-list").replaceChildren(...history.map(historyItem));
  }

  /** One thing with the ledger. Gives false when it failed, and then says why. */
  async function wait(words, work) {
    if (session.busy) return false;
    note = { words, running: true };
    try {
      await session.run(work);
      note = null;
      return true;
    } catch (error) {
      // The contract says no to a question too, for example about something that is not a contract with code.
      const reason = tripwireErrorName(error.message);
      note = { words: reason ? [`refusal.${reason}`] : trouble(error), failed: true, tx: error.tx };
      return false;
    } finally {
      render();
    }
  }

  async function read(payer) {
    const [{ wasmHash, status: approval }, terms] = await Promise.all([
      payer.look(target),
      readTerms(session.testnet, session.tripwire, payer.address, target),
    ]);
    if (!wasmHash) throw new WalletError("refusal.NotWasmContract"); // a coin of the network: there is nothing to approve
    seen = { wasmHash, status: approval, limits: terms.limits };
  }

  /** Is it the address of a contract? If not, the field says so. */
  function judge(address) {
    const isGood = isContract(address);
    $("find-error").textContent = isGood ? "" : t(address ? "check.badContract" : "check.noContract");
    find.elements.contract.setAttribute("aria-invalid", String(!isGood));
    return isGood;
  }
  function lookUp() {
    const address = find.elements.contract.value.trim();
    if (!judge(address)) return find.elements.contract.focus();
    seen = answer = null;
    isWarned = false;
    target = address;
    return wait(["check.reading"], read);
  }

  /** act(payer) gives { ok, reason, tx }. did: how the history calls it, and how it calls a refusal. */
  async function send(act, did, refusedAs, amount = null) {
    answer = null;
    isWarned = false;
    let isRead = true;
    const isDone = await wait(["pay.sending"], async (payer) => {
      const { ok, reason, tx, lostEnd, endPassed } = await act(payer);
      isWarned = Boolean(endPassed);
      const words = amount === null ? {} : { amount: plain(amount) };
      session.note({ did: ok ? did : refusedAs, target, tx, ...words, ...(!ok && { reason }) });
      answer = { ok, words: ok ? [[`pay.done.${did}`, words], ...(lostEnd ? [["pay.lostEnd"]] : [])] : [["pay.refused"], [`refusal.${reason}`], ...(endPassed ? [["pay.endPassed"]] : [])] };
      onOutcome(ok, amount === null && ok ? null : { reason: ok ? null : reason, limited: Boolean(seen?.limits) });
      isRead = await read(payer).then(() => true, () => false);
    });
    // The ledger has answered, so this is no failure. Only what is shown of the contract is old now.
    if (!isDone || isRead) return;
    seen = null;
    note = { words: ["pay.unread"] };
    render();
  }

  find.addEventListener("submit", (event) => {
    event.preventDefault();
    lookUp();
  });
  find.addEventListener("input", () => {
    $("find-error").textContent = "";
    find.elements.contract.removeAttribute("aria-invalid");
  });
  $("demo-shop").addEventListener("click", async () => {
    let shop = null;
    if (await wait(["trick.preparing"], async () => (shop = await openShop()))) {
      find.elements.contract.value = shop.address;
      lookUp();
    }
  });
  // What was looked at is what is approved: when other code runs there by then, the contract refuses.
  $("approve").addEventListener("click", async () => {
    const own = ownLimits();
    const { wasmHash } = seen;
    let isLimited = false;
    await send(async (payer) => {
      if (own) {
        const limited = await payer.setLimits(target, own);
        if (!limited.ok) return limited; // without its limits it is not approved
        isLimited = true;
        session.note({ did: "limited", target, tx: limited.tx });
      }
      try {
        return await payer.approve(target, wasmHash);
      } catch (error) {
        if (isLimited) await read(payer).catch(() => (seen = null)); // the limits it shows are old
        throw error;
      }
    }, "approved", "notApproved");
    if (!isLimited || answer) return;
    answer = { ok: true, words: [["pay.onlyLimits"]] }; // the second signature failed, the first one counts
    render();
  });

  /** Empty: null. Not an amount: undefined, and it says so. */
  function amountOf(field, error, { needed }) {
    const text = field.value.trim();
    const units = text ? parseAmount(text, DECIMALS) : null;
    const isGood = text ? units !== null && units > 0n : !needed;
    error.textContent = isGood ? "" : t("pay.badAmount");
    field.setAttribute("aria-invalid", String(!isGood));
    if (isGood) return units;
    field.focus();
    return undefined;
  }
  limits.addEventListener("submit", (event) => {
    event.preventDefault();
    const { perPayment, perDay } = limits.elements;
    const one = amountOf(perPayment, $("limits-error"), { needed: !perDay.value.trim() });
    if (one === undefined) return;
    const day = amountOf(perDay, $("limits-error"), { needed: false });
    if (day === undefined) return;
    const isSure = isWarned; // payments that had come to an end would pass again, so that is not done without asking
    send(async (payer) => {
      const before = await payer.terms(target); // a field that is left empty changes nothing
      if (before.limits && before.limits.token !== XLM) throw new WalletError("pay.otherCoin"); // not replaced silently
      return payer.changeLimits(target, before.limits, { perPayment: one, perDay: day }, () => isSure);
    }, "limited", "notLimited");
  });
  $("limits-lift").addEventListener("click", () => send((payer) => payer.setLimits(target, null), "lifted", "notLimited"));
  pay.addEventListener("submit", (event) => {
    event.preventDefault();
    const units = amountOf(pay.elements.amount, $("pay-error"), { needed: true });
    if (units === undefined) return;
    send((payer) => payer.pay(target, units), "paid", "refused", units);
  });

  session.addEventListener("change", render);
  window.addEventListener("pw:locale", render);
  render();
  return {
    /** Takes the approval of a contract back, whatever is looked at now. */
    revoke(address) {
      if (session.busy) return;
      target = address;
      seen = null;
      find.elements.contract.value = address;
      return send((payer) => payer.revoke(address), "revoked", "notRevoked");
    },
    /** The address of this page may name a contract: the passport of the main page leads here with one. */
    fill(address) {
      find.elements.contract.value = address;
      if (session.payer && judge(address)) lookUp();
    },
  };
}
