// "How it decides": the questions of the contract, and where the last payment stopped.
import { ELSEWHERE, QUESTIONS, answers } from "../../../src/questions.js";
import { $, element } from "../dom.js";
import { t } from "../i18n/i18n.js";
import { status } from "../status.js";

const SIGNS = { yes: "ok", no: "held", unasked: "info" };

/** What a step of a trick says about the questions. null: nothing was paid with it. */
export function verdictOf({ id, reason }) {
  if (reason) return { reason, limited: true };
  if (["arrived", "drop1", "drop2"].includes(id)) return { reason: null, limited: true };
  return ["plain", "swept"].includes(id) ? { past: true } : null;
}

/** session: see session.js. */
export function createQuestionsView({ session }) {
  let owner = session.payer?.address ?? null;
  let verdict = null; // { reason, limited } of the last payment, or { past: true } when it went past PixelWarden

  /** An error: its name, what it means and what to do. */
  function meaning(name) {
    const text = element("p");
    text.append(element("code", name), " ", t(`refusal.${name}`), " ", element("b", t(`remedy.${name}`)));
    return text;
  }

  /** The question is what opens the answer to "and if not?". */
  function question({ id, stops }, number, answer) {
    const item = element("li", "", { class: { no: "held", unasked: "unasked" }[answer] ?? "" });
    const more = element("details");
    more.open = answer === "no";
    more.append(element("summary", `${number}. ${t(`decide.q.${id}`)}`), ...(answer === "no" ? [] : [element("p", t("decide.ifNot"))]), ...(answer === "no" ? [verdict.reason] : stops).map(meaning)); // of a refusal only the one that happened
    item.append(more);
    if (answer) item.append(status(SIGNS[answer], "", t(`decide.${answer}`)));
    return item;
  }

  /** The line over the questions. */
  function summary() {
    if (!verdict) return t("decide.idle");
    if (verdict.past) return t("decide.past");
    const { reason } = verdict;
    if (!reason) return t("decide.passed");
    if (ELSEWHERE.includes(reason)) return t("decide.before", { reason });
    const number = QUESTIONS.findIndex(({ stops }) => stops.includes(reason)) + 1;
    return number ? t("decide.stopped", { number }) : `${t("decide.after")} ${t(`refusal.${reason}`)}`;
  }

  function render() {
    const isAsked = verdict && !verdict.past && !ELSEWHERE.includes(verdict.reason);
    const states = isAsked ? answers(verdict) : [];
    $("decide-note").textContent = summary();
    $("decide-list").replaceChildren(...QUESTIONS.map((each, i) => question(each, i + 1, states[i])));
    $("decide-others").replaceChildren(...ELSEWHERE.map(meaning));
    if (ELSEWHERE.includes(verdict?.reason)) $("decide-others").parentElement.open = true;
    $("decide-see").hidden = !verdict;
  }

  session.addEventListener("change", () => {
    const address = session.payer?.address ?? null;
    if (address === owner) return;
    owner = address;
    verdict = null; // it was about a payment of another wallet
    render();
  });
  window.addEventListener("pw:locale", render);
  render();
  return {
    show(now) {
      verdict = now;
      render();
    },
  };
}
