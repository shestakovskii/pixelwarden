import { StrKey } from "@stellar/stellar-sdk";
import { readCalled, readChangeable } from "../../src/account.js";
import { compareCode } from "../../src/functions.js";
import { PUBLIC, TESTNET, args, openServer, retryBusy, toHex } from "../../src/network.js";
import { readHistory, readKeepers } from "../../src/history.js";
import { readPassport } from "../../src/passport.js";
import { readTerms } from "../../src/terms.js";
import { fingerprint } from "../../src/wasm-file.js";
import examples from "../examples.json";
import { $, element, labelled, short } from "./dom.js";
import { failure } from "./failure.js";
import { createFileView } from "./file-view.js";
import { t } from "./i18n/i18n.js";
import { createMound } from "./mound.js";
import { explorerLink } from "./run-view.js";
import { status, statusRow } from "./status.js";
import { fetchShownWasm } from "./story-view.js";
import { passportVerdict } from "./verdict.js";

const VERDICT = {
  Unchanged: { look: "ok", title: "passport.unchanged", sign: "ok", word: "status.same" },
  Changed: { look: "tripped", title: "passport.changed", sign: "bad", word: "status.changed" },
  NextAccepted: { look: "ok", title: "passport.nextAccepted", sign: "ok", word: "status.next" },
  NotApproved: { look: "", title: "passport.notApproved", sign: "info", word: "status.notApproved" },
  sameFile: { look: "ok", title: "passport.sameFile" },
  otherFile: { look: "tripped", title: "passport.otherFile" },
  found: { look: "", title: "passport.found" },
};

const SHOWN_CHANGES = 3;
const SHOWN_FUNCTIONS = 12;
const SAID = 2000; // ms

/** Well-known contracts of the public network. The names are proper names, the words after them are in the language files. */
const KNOWN = {
  blend: "CAJJZSGMMM3PD7N33TAPHGBUGTB43OC73HVIK2L2G6BNGGGYOSSYBXBD",
  soroswap: "CAG5LRYQ5JVEUI5TEID72EYOVX44TTUJT5BQR2J6J77FH65PCCFAJDDH",
  reflector: "CALI2BYU2JE6WVRUFYTS6MSBNEHGJ35P4AVCZYF3B6QOE3QKOB2PLE6M",
};

function sourceAnswer({ repo, attested }) {
  if (!repo) return "none";
  return attested === null ? "unknown" : attested ? "attested" : "missing";
}

/** What the payer allows besides the code, as sentences. */
function limitTexts({ token, perPayment, perDay, spent, until }) {
  return [
    perPayment && t("passport.limit.payment", { amount: perPayment }),
    perDay && t("passport.limit.day", { amount: perDay, spent }),
    until && t("passport.limit.until", { day: until }),
    t("passport.limit.token", { token }),
  ].filter(Boolean);
}

function historyNodes({ since, changes }, network) {
  const day = since.slice(0, 10);
  if (!changes.length) return [t("passport.history.none", { day })];
  const list = element("ul", "", { class: "changes" });
  for (const { at, tx, undone } of changes.slice(0, SHOWN_CHANGES)) {
    const item = element("li", `${at.slice(0, 16).replace("T", " ")} UTC `);
    item.append(explorerLink(t("story.transaction"), `tx/${tx}`, network));
    if (undone) item.append(` (${t("passport.history.undone")})`);
    list.append(item);
  }
  return [t("passport.history.since", { day, count: changes.length }), list];
}

function keeperNodes({ replaceable, keepers }, network) {
  if (!replaceable) return [t("passport.keepers.nobody")];
  if (!keepers.length) return [t("passport.keepers.unknown")];
  const nodes = keepers.flatMap(({ name, address, signatures }) => {
    const line = element("p", `${name.slice(0, 40)}: `);
    line.append(explorerLink(short(address), `${address.startsWith("C") ? "contract" : "account"}/${address}`, network));
    if (signatures) line.append(". ", t("passport.keepers.signatures", { count: signatures }));
    return line;
  });
  return [...nodes, element("p", t("passport.keepers.hint"), { class: "note" })];
}

/** The functions that another version of the code has, lacks or has changed. The names in them are written by strangers. */
function differenceNodes({ kind, answer, failed }) {
  const intro = element("p", t(`passport.diff.${kind}`));
  if (failed) return [intro, element("p", t(failed), { class: "note" })];
  if (!answer) return [intro, element("span", t("check.reading"), { class: "shimmer" })];
  const lines = [
    ...answer.added.map((text) => ["added", text]),
    ...answer.removed.map((text) => ["removed", text]),
    ...answer.changed.map(([before, after]) => ["changed", before, after]),
  ];
  const list = element("ul", "", { class: "changes" });
  for (const [what, ...texts] of lines.slice(0, SHOWN_FUNCTIONS)) {
    const item = element("li", "", { class: what });
    item.append(element("b", t(`passport.diff.${what}`)), ...texts.flatMap((text) => [" ", element("code", text.slice(0, 200))]));
    list.append(item);
  }
  const nodes = [intro, lines.length ? list : element("p", t("passport.diff.same"))];
  if (lines.length > SHOWN_FUNCTIONS) nodes.push(element("p", t("passport.diff.more", { count: lines.length - SHOWN_FUNCTIONS })));
  const [before, after] = answer.replaceable;
  if (before !== after) nodes.push(element("p", t(after ? "passport.diff.opened" : "passport.diff.closed")));
  if (lines.some((texts) => texts.at(-1).endsWith("(?)"))) nodes.push(element("p", t("passport.diff.hidden"), { class: "note" }));
  return [...nodes, element("p", t("passport.diff.hint"), { class: "note" })];
}

/** A link that opens this page with the same contract, for somebody else. */
function shareLink(contractId, isPublic) {
  const link = new URL(location.pathname, location.href);
  link.search = new URLSearchParams({ contract: contractId, ...(isPublic && { net: "public" }) });
  link.hash = "check-contract";
  const node = element("a", t("check.link"), { class: "quiet", href: link.href, "aria-live": "polite" });
  node.addEventListener("click", async (event) => {
    event.preventDefault();
    try {
      await navigator.clipboard.writeText(link.href);
      node.textContent = t("prove.copied");
    } catch {
      history.replaceState(history.state, "", link); // not allowed here: then the address bar has it
      node.textContent = t("check.link.bar");
    }
    setTimeout(() => (node.textContent = t("check.link")), SAID);
  });
  return node;
}

/** The command that approves this code from a terminal. The hash in it is the one on the page: other code would be refused. */
function commandButton(contractId, wasmHash) {
  const command = `npm run pay -- ${contractId} --approve ${wasmHash}`;
  const node = element("button", t("check.command"), { type: "button", class: "quiet", title: command, "aria-live": "polite" });
  node.addEventListener("click", async () => {
    const isCopied = await navigator.clipboard?.writeText(command).then(() => true, () => false);
    if (isCopied) {
      node.textContent = t("prove.copied");
      setTimeout(() => (node.textContent = t("check.command")), SAID);
      return;
    }
    const text = element("code", command); // not allowed here: it is marked, ready to be copied by hand
    node.replaceWith(text);
    getSelection().selectAllChildren(text);
  });
  return node;
}

/** The contracts an account has called. onOpen(contractId): the visitor wants to see one of them. */
function accountNodes({ contracts, more, changeable }, onOpen) {
  if (!contracts.length) return [element("h3", t("account.empty")), element("p", t("account.hint"), { class: "note" })];
  const list = element("ul", "", { class: "changes called" });
  for (const { contractId, count, last } of contracts) {
    const item = element("li");
    const open = element("button", short(contractId), { type: "button", class: "example", title: contractId });
    open.addEventListener("click", () => onOpen(contractId));
    const answer = changeable?.[contractId];
    const change = changeable
      ? element("p", t(["reference", "asset"].includes(answer) ? `passport.kind.${answer}` : `account.change.${answer}`))
      : element("p", t("check.reading"), { class: "shimmer" });
    item.append(open, " ", t("account.calls", { count, day: last.slice(0, 10) }), change);
    list.append(item);
  }
  const nodes = [element("h3", t("account.title")), element("p", t("account.todo"), { class: "todo" }), list];
  if (more) nodes.push(element("p", t("passport.diff.more", { count: more })));
  return [...nodes, element("p", t("account.hint"), { class: "note" })];
}

/** The form that reads one contract and shows its passport. onRead(): a contract was read. onAnswer(), onNothing(): there is something to see, or no longer. onVerdict(good): there is something to compare, and the answer. */
export function createCheck({ testnet, tripwire, store, onRead, onAnswer = () => {}, onNothing = () => {}, onVerdict, onWatch }) {
  const form = $("check");
  const submit = form.querySelector("button[type=submit]");
  const mound = createMound($("mound"));
  const servers = { testnet: testnet.server, public: openServer(PUBLIC) };
  const networkOf = ({ isPublic }) => (isPublic ? PUBLIC : TESTNET);
  let latest = 0;
  let shown = null;
  let cameFrom = null; // the list of an account from which the contract being asked about was opened
  let difference = null; // { key, kind, answer or failed }: the code that runs now, and an older one

  /** True, false, or null when there is no file or no code to compare it with. */
  const sameFile = () => (file.hash && shown?.passport?.wasmHash ? file.hash === shown.passport.wasmHash : null);

  /** The title and the colour of the passport. */
  const verdict = () => VERDICT[passportVerdict(shown.approval?.status, sameFile())];

  /** What to do now. */
  const advice = () => (shown.isPublic && verdict() !== VERDICT.otherFile ? "passport.todo.public" : verdict().title.replace("passport.", "passport.todo."));

  /** The answer in a few words, for whoever hears the page. The same words again would be read again. */
  function speak() {
    const { reading, error, account } = shown;
    const words = reading ? [["check.reading"]] : error ? [error] : account ? [[account.contracts.length ? "account.title" : "account.empty"]] : [[verdict().title], ...(shown.passport.wasmHash ? [[advice()]] : [])];
    const text = words.map((one) => t(...one)).join(" ");
    if ($("check-says").textContent !== text) $("check-says").textContent = text;
  }

  const netStatus = () => (shown.isPublic ? [status("info", t("status.network"), t("status.public"))] : []);
  function statuses({ passport, approval }) {
    const list = netStatus();
    if (approval) {
      const { sign, word } = VERDICT[approval.status];
      list.push(status(sign, t("status.code"), t(word)));
    }
    if (sameFile() !== null) {
      list.push(status(sameFile() ? "ok" : "bad", t("status.file"), t(sameFile() ? "status.sameFile" : "status.otherFile")));
    }
    const source = sourceAnswer(passport);
    list.push(status(source === "attested" ? "ok" : "info", t("passport.source"), t(`status.source.${source}`)));
    return statusRow(list);
  }

  function passportNodes({ passport, approval, terms, more }) {
    const list = element("dl");
    const row = (key, ...values) => {
      const cell = element("dd");
      cell.append(...values);
      const pair = element("div"); // so that a wide page can put them beside each other
      pair.append(element("dt", t(key)), cell);
      list.append(pair);
    };
    const network = networkOf(shown);
    const title = element("h3", t(verdict().title));
    const todo = element("p", t(advice()), { class: "todo" });
    row("passport.contract", explorerLink(passport.contractId, `contract/${passport.contractId}`, network));
    row("passport.type", t(`passport.kind.${passport.kind}`));
    const actions = element("div", "", { class: "passport-actions" });
    if (shown.from) {
      const back = element("button", t("account.back"), { type: "button", class: "quiet" });
      back.addEventListener("click", backTo(shown.from));
      actions.append(back);
    }
    const link = shareLink(passport.contractId, shown.isPublic);
    if (!passport.wasmHash) {
      actions.append(link);
      return [title, ...(shown.isPublic ? [statusRow(netStatus())] : []), list, actions];
    }

    row("passport.now", element("code", passport.wasmHash));
    if (approval?.approved) row("passport.approved", element("code", approval.approved));
    if (file.hash) row("passport.file", element("code", file.hash));
    row("passport.source", t(`passport.source.${sourceAnswer(passport)}`, { repo: passport.repo }));
    if (difference) row("passport.diff", ...differenceNodes(difference));
    if (terms?.error) row("passport.limits", element("span", t(...terms.error), { class: "error" }));
    if (terms?.limits) row("passport.limits", limitTexts(terms.limits).join(" "));
    if (terms?.next) {
      const { wasmHash, from } = terms.next;
      row("passport.next", element("code", wasmHash), element("p", from ? t("passport.next.from", { day: from }) : t("passport.next.any")));
    }
    // The ledger is asked about these after the rest is on the page.
    for (const [name, nodes] of [["keepers", keeperNodes], ["history", historyNodes]]) {
      if (passport.kind !== "wasm") break; // there another contract decides, as "Type" says
      const { answer, error } = more?.[name] ?? {};
      if (error) row(`passport.${name}`, element("span", t(...error), { class: "error" }));
      else row(`passport.${name}`, ...(answer ? nodes(answer, network) : [element("span", t("check.reading"), { class: "shimmer" })]));
    }
    if (shown.isPublic) {
      actions.append(link); // PixelWarden and its watch are on testnet only
      return [title, todo, statuses({ passport, approval }), list, actions];
    }
    const watched = store.isWatched(passport.contractId);
    const watch = element("button", t(watched ? "check.saved" : "check.save"), { type: "button" });
    watch.disabled = watched;
    watch.addEventListener("click", () => {
      // The payer approved other code: he must not hear "Same code" about the one that replaced it. A stranger's approval is not his.
      store.watch(passport.contractId, passport.wasmHash, shown.from ? undefined : (approval?.accepted ?? undefined));
      onWatch();
    });
    const trial = element("a", t("check.trial"), { class: "quiet", href: `./wallet.html?contract=${passport.contractId}#pay` });
    actions.append(watch, trial);
    // Nobody is led to approve code that was swapped, or that he has approved already.
    if ([VERDICT.found, VERDICT.sameFile, VERDICT.NotApproved].includes(verdict())) {
      actions.append(commandButton(passport.contractId, passport.wasmHash));
    }
    actions.append(link);
    return [title, todo, statuses({ passport, approval }), list, actions];
  }

  function render() {
    if (!shown) return;
    form.classList.toggle("is-busy", Boolean(shown.reading));
    speak();
    if (shown.reading) {
      $("passport").className = "is-reading";
      $("passport").replaceChildren(element("p", t("check.reading"), { class: "shimmer" }));
      return;
    }
    $("passport").className = shown.error ? "" : verdict().look;
    $("passport").replaceChildren(
      ...(shown.error ? [element("p", t(...shown.error), { class: "error" })]
        : shown.account ? accountNodes(shown.account, openFrom(shown))
        : passportNodes(shown)),
    );
  }

  /** On testnet whoever called a contract may have approved it too, so the account becomes the payer to compare with. */
  const openFrom = (list) => (contractId) => {
    fill({ contractId, owner: list.isPublic ? "" : list.account.address, isPublic: list.isPublic });
    cameFrom = list;
    form.requestSubmit();
  };
  const backTo = (list) => () => {
    latest++; // whatever is still being read about the contract is not waited for
    fill({ contractId: list.account.address, isPublic: list.isPublic });
    show(list);
    $("passport").querySelector("button").focus();
  };

  /** Which other code there is to compare with: what the payer approved, the visitor's file, or what ran before the last change. */
  function otherCode({ passport, approval, more }) {
    if (!passport?.wasm) return null;
    if (approval?.approved && approval.approved !== passport.wasmHash) return { kind: "approved", hash: approval.approved };
    if (sameFile() === false) return { kind: "file", hash: file.hash, bytes: file.bytes };
    const before = more?.history?.answer?.changes[0]?.before;
    return before && before !== passport.wasmHash ? { kind: "history", hash: before } : null;
  }
  async function compare() {
    const other = otherCode(shown);
    const key = other && [other.kind, other.hash, shown.passport.wasmHash].join();
    if (key === (difference?.key ?? null)) return;
    difference = other && { key, kind: other.kind };
    if (!other) return;
    const { passport, isPublic } = shown;
    const server = servers[isPublic ? "public" : "testnet"];
    let found;
    try {
      const older = other.bytes ?? (await retryBusy(() => server.getContractWasmByHash(other.hash, "hex")));
      found = { answer: await compareCode(older, passport.wasm) };
    } catch (error) {
      // Nobody answered, or the ledger has let go of the old code.
      const [reason] = failure(isPublic ? "check.failed.public" : "check.failed", error);
      found = { failed: reason.startsWith("error.network") ? reason : "passport.diff.unreadable" };
    }
    if (difference?.key !== key) return;
    difference = { ...difference, ...found };
    render();
  }

  /** The letters and the warden answer once per result, not on every repaint. */
  function announce() {
    compare();
    render();
    const { look } = verdict();
    mound.set(shown.reading ? "busy" : shown.error || look === "tripped" ? "bad" : look || "rest");
    if (look) onVerdict(look === "ok");
  }
  const show = (result) => {
    shown = result;
    announce();
  };
  /** The answer has a page of its own. Whoever has gone elsewhere meanwhile stays there. */
  let askedAt = 0; // null: he came for this answer, wherever the page stands
  function reveal() {
    const away = askedAt !== null && Math.abs(scrollY - askedAt) > innerHeight / 2;
    if (!away && !document.querySelector("dialog[open]")) onAnswer();
  }

  const wrong = {}; // field -> what is wrong with it
  function showWrong() {
    for (const name of ["contract", "owner"]) {
      $(`${name}-error`).textContent = wrong[name] ? t(wrong[name]) : "";
      if (wrong[name]) form.elements[name].setAttribute("aria-invalid", "true");
      else form.elements[name].removeAttribute("aria-invalid");
    }
  }
  /** What was read before says nothing about this address. */
  function refuseField(name, key) {
    wrong[name] = key;
    showWrong();
    shown = null;
    $("passport").className = "";
    $("passport").replaceChildren();
    $("check-says").textContent = "";
    onNothing();
    form.classList.remove("is-busy");
    mound.set("bad");
    form.elements[name].focus();
  }

  const refuse = (error) => {
    show({ error, isPublic: form.elements.public.checked });
    reveal();
  };

  const file = createFileView({
    onChange: () => {
      if (shown?.passport) announce();
    },
  });

  async function readApproval(owner, contractId) {
    const report = await testnet.read(
      tripwire,
      "check",
      args.address(owner),
      args.address(contractId),
    );
    const [state] = report.status;
    const approved = report.approved && toHex(report.approved);
    // The next version counts as approved from the moment the payer accepts it.
    return { status: state, approved, accepted: state === "NextAccepted" ? toHex(report.current) : approved };
  }

  /** A slow answer does not hold the passport, and one that does not come says so in its own line. */
  function readMore({ contractId, wasm }, server, failed, outdated) {
    const add = (name, value) => {
      if (outdated()) return;
      shown = { ...shown, more: { ...shown.more, [name]: value } };
      compare();
      render();
    };
    for (const [name, asked] of [
      ["keepers", readKeepers(server, contractId, wasm)],
      ["history", readHistory(server, contractId, outdated)],
    ]) {
      asked.then(
        (answer) => add(name, { answer }),
        (error) => add(name, { error: failure(failed, error) }),
      );
    }
  }

  async function checkAccount(address, isPublic, server, outdated) {
    const suffix = isPublic ? ".public" : "";
    try {
      const called = await readCalled(networkOf({ isPublic }), address);
      if (outdated()) return;
      if (!called) return refuse([`account.missing${suffix}`]);
      const list = { account: { address, ...called }, isPublic };
      show(list);
      submit.disabled = false; // the rest is a line in the list, nobody has to wait for it
      reveal();
      const answers = await Promise.all(
        called.contracts.map(async ({ contractId }) => [contractId, await readChangeable(server, contractId).catch(() => "unknown")]),
      );
      list.account.changeable = Object.fromEntries(answers); // also for whoever comes back to the list
      if (shown === list) render();
    } catch (error) {
      if (!outdated()) refuse(failure(`account.failed${suffix}`, error));
    } finally {
      if (!outdated()) submit.disabled = false;
    }
  }

  /** The payer's approvals are on testnet, so on the public network there is no payer to ask about. */
  const showNetwork = () => ($("owner-field").hidden = form.elements.public.checked);
  form.elements.public.addEventListener("change", showNetwork);
  showNetwork(); // a browser may bring back what was chosen before the page was loaded anew

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const thisCheck = ++latest;
    const outdated = () => thisCheck !== latest;
    const contractId = form.elements.contract.value.trim();
    const isPublic = form.elements.public.checked;
    const server = servers[isPublic ? "public" : "testnet"];
    const failed = isPublic ? "check.failed.public" : "check.failed";
    const owner = isPublic ? "" : form.elements.owner.value.trim();
    const from = cameFrom;
    cameFrom = null;
    submit.disabled = false;
    askedAt = scrollY;
    wrong.contract = wrong.owner = null;
    showWrong();
    const isAccount = StrKey.isValidEd25519PublicKey(contractId);
    if (!isAccount && !StrKey.isValidContract(contractId)) {
      return refuseField("contract", contractId ? "check.badAddress" : "check.noContract");
    }
    if (owner && !StrKey.isValidEd25519PublicKey(owner) && !StrKey.isValidContract(owner)) {
      return refuseField("owner", "check.badOwner");
    }
    submit.disabled = true;
    show({ reading: true, isPublic });
    if (isAccount) return checkAccount(contractId, isPublic, server, outdated);
    try {
      const [passport, approval, terms] = await Promise.all([
        readPassport(server, contractId),
        owner ? readApproval(owner, contractId) : null,
        // Without them the verdict still stands, so a failure here stays in its own line.
        owner ? readTerms(testnet, tripwire, owner, contractId).catch((error) => ({ error: failure("check.failed", error) })) : null,
      ]);
      if (outdated()) return;
      // Whoever comes from the list of an account may be looking at a stranger: that approval is not the visitor's own.
      if (approval?.accepted && passport.wasmHash && !from) {
        store.compareWithApproved(contractId, approval.accepted, passport.wasmHash);
      }
      show({ passport, approval, terms, isPublic, from });
      reveal();
      if (passport.kind === "wasm" && passport.wasm) readMore(passport, server, failed, outdated);
      onRead();
    } catch (error) {
      if (!outdated()) refuse(failure(failed, error));
    } finally {
      if (!outdated()) submit.disabled = false;
    }
  });
  form.addEventListener("input", (event) => {
    if (["file", "checkbox"].includes(event.target.type)) return;
    wrong[event.target.name] = null;
    showWrong();
    mound.set("rest");
    mound.typed();
  });

  function fill({ contractId, owner = "", isPublic = false }) {
    form.elements.contract.value = contractId;
    form.elements.owner.value = owner;
    form.elements.public.checked = isPublic;
    showNetwork();
  }
  function example(name, asked, prepare, place = "examples") {
    const button = labelled(`check.example.${name}`, { type: "button", class: "example" }, "button");
    button.addEventListener("click", async () => {
      fill(asked);
      askedAt = scrollY;
      const mine = ++latest; // whatever is asked for after this press counts instead of it
      const outdated = () => mine !== latest;
      try {
        await prepare(outdated);
        if (!outdated()) form.requestSubmit();
      } catch (error) {
        if (outdated()) return;
        submit.disabled = false;
        refuse(failure("check.failed", error));
      }
    });
    $(place).append(button);
  }
  // The file the shop showed before it swapped its code belongs to one example, not to the others.
  let shownHash = null;
  const forgetShown = () => {
    if (file.hash && file.hash === shownHash) file.remove();
  };
  example("swapped", examples.swapped, forgetShown);
  example("reapproved", examples.reapproved, forgetShown);
  example("limits", examples.limits, forgetShown);
  example("file", examples.swapped, async (outdated) => {
    const shop = new File([await fetchShownWasm()], "shop.wasm");
    if (outdated()) return;
    shownHash = await fingerprint(shop);
    if (!outdated()) await file.read(shop);
    if (outdated()) forgetShown();
  });
  for (const [name, contractId] of Object.entries(KNOWN)) example(name, { contractId, isPublic: true }, forgetShown, "examples-public");

  store.addEventListener("change", render);
  window.addEventListener("pw:locale", () => {
    render();
    showWrong();
  });
  return {
    /** Somebody has sent a link to a contract, see shareLink(). It is only read. */
    open(contractId, isPublic) {
      fill({ contractId, isPublic });
      form.requestSubmit();
      askedAt = null;
    },
  };
}
