// The registered wallet at a glance: its money, what may still be spent today, and the contracts it approved.
import { XLM } from "../../../src/payer.js";
import { hasEnded, toMoment } from "../../../src/terms.js";
import { $, button, element } from "../dom.js";
import { applyI18n, t } from "../i18n/i18n.js";
import { nameOf } from "./names.js";
import { about, plain, xlm } from "./words.js";

const LOOK = { Unchanged: "ok", NextAccepted: "ok", Changed: "bad", Unknown: "" };

function tile(name, value, { look = "", note = "", share = null } = {}) {
  const item = element("li", "", { class: look });
  item.append(element("span", t(`dash.${name}`)), element("b", value));
  if (share !== null) {
    const bar = element("i", "", { class: "bar", "aria-hidden": "true" });
    bar.style.setProperty("--share", share);
    item.append(bar);
  }
  if (note) item.append(element("small", note));
  return item;
}

/** onOpen(target): show this contract in the part "Pay". onRevoke(target): take the approval back. */
export function createDashboard({ session, overview, onOpen, onRevoke }) {
  function limitsOf({ limits, status }) {
    if (status === "Changed") return t("dash.refused");
    if (!limits) return t("dash.noLimits");
    if (limits.token !== XLM) return t("dash.otherCoin");
    if (hasEnded(limits)) return t("refusal.Expired");
    const { per_payment: once, per_day: day, until } = limits;
    if (once != null && day != null) return t("dash.both", { once: plain(once), day: plain(day) });
    if (once != null) return t("dash.once", { once: plain(once) });
    if (day != null) return t("dash.day", { day: plain(day) });
    return until == null ? t("dash.noLimits") : t("passport.limit.until", { day: toMoment(until) });
  }

  function row(contract) {
    const { target, status, wasmHash } = contract;
    const item = element("li");
    const state = element("span", "", { class: `state ${LOOK[status]}` });
    state.append(element("b", t(`dash.status.${status}`)), element("small", limitsOf(contract)));
    const actions = element("span", "", { class: "acts" });
    actions.append(button(status === "Changed" ? "dash.look" : "dash.pay", () => onOpen(target)), button("dash.revoke", () => onRevoke(target), { class: "quiet" }));
    for (const one of actions.children) one.disabled = session.busy;
    item.append(nameOf(target, wasmHash), state, actions);
    applyI18n(item);
    return item;
  }

  function render() {
    const { balance } = session;
    const { data, state } = overview;
    const contracts = data?.contracts ?? [];
    const { left, all, free } = data?.today ?? {};
    const { swapped = 0, unread = 0 } = data ?? {};
    const notRead = unread ? t("dash.unread", { count: unread }) : "";
    const notes = (...texts) => texts.filter(Boolean).join(", ");
    const wait = "...";
    const mayGet = all ? t("dash.leftOf", { left: plain(left), all: plain(all) }) : free ? t("dash.unlimited") : xlm(0n);
    $("dash-tiles").replaceChildren(
      tile("balance", balance === null ? t("wallet.empty") : balance === undefined ? wait : about(balance), { look: "kept", note: t("dash.play") }),
      tile("today", data ? mayGet : wait, { look: "kept", share: all ? Number((left * 100n) / all) / 100 : null, note: notes(all && free ? t("dash.free", { count: free }) : "", notRead) }),
      tile("needs", data ? String(swapped) : wait, { look: swapped ? "gone" : "", note: notes(swapped ? t("dash.swapped") : data && !unread ? t("dash.fine") : "", notRead) }),
    );
    $("dash-list").replaceChildren(...contracts.map(row));
    $("dash-empty").hidden = !data || contracts.length + data.moreContracts > 0;
    $("dash-more").textContent = data?.moreContracts ? t("dash.more", { count: data.moreContracts }) : "";
    $("dash-note").textContent = state ? t(`dash.${state}`) : "";
    $("dash-note").classList.toggle("shimmer", state === "reading");
    $("dash-note").classList.toggle("error", state === "failed");
    $("dash-again").disabled = state === "reading" || session.busy;
  }

  $("dash-again").addEventListener("click", () => {
    session.refresh();
    overview.read({ again: true });
  });
  overview.addEventListener("change", render);
  session.addEventListener("change", render);
  window.addEventListener("pw:locale", render);
  render();
}
