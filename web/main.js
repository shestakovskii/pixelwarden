import { StrKey } from "@stellar/stellar-sdk";
import { TESTNET, Testnet, args, toHex } from "../src/network.js";
import { readPassport } from "../src/passport.js";
import { STORY_TEXT, playStory } from "../src/story.js";
import { tripwire } from "../deployments.json";
import examples from "./examples.json";
import recorded from "./recorded-run.json";
import reviewedUrl from "../wasm/demo_till.wasm?url";
import replacementUrl from "../wasm/demo_till_swapped.wasm?url";

const testnet = new Testnet();
const $ = (id) => document.getElementById(id);

function element(tag, text, attributes = {}) {
  const node = document.createElement(tag);
  node.textContent = text;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

const link = (text, path) =>
  element("a", text, { href: `${TESTNET.explorer}/${path}`, target: "_blank", rel: "noopener" });

/* ---- The story ---- */

const WIRE = {
  approved: ["ok", "Approved. Transfers go through."],
  paid: ["ok", "Approved. Transfers go through."],
  swapped: ["tripped", "The code changed. Transfers are refused."],
  refused: ["tripped", "The code changed. Transfers are refused."],
  refusedEarly: ["tripped", "The code changed. Transfers are refused."],
  reapproved: ["ok", "New code approved by the payer. Transfers go through."],
  paidAgain: ["ok", "New code approved by the payer. Transfers go through."],
};

function setWire(stepId) {
  const [state, label] = WIRE[stepId] ?? ["idle", "Not approved yet."];
  $("wire").dataset.state = state;
  $("wire-label").textContent = label;
}

function showStep(step) {
  const item = element("li", "");
  item.append(element("span", STORY_TEXT[step.id]));
  if (step.tx) item.append(link("transaction", `tx/${step.tx}`));
  if (step.wasmHash) item.append(element("code", `code ${step.wasmHash}`));
  if (step.reason) {
    item.className = "refused";
    item.append(element("code", `Tripwire error: ${step.reason}`));
  }
  $("steps").append(item);
}

function showRecorded() {
  recorded.steps.forEach(showStep);
  setWire("refused");
  const day = recorded.recordedAt.slice(0, 10);
  $("story-note").textContent =
    `Recorded on testnet on ${day}. Every step links to its transaction. ` +
    "Press the button to repeat it now with new throwaway accounts. It takes about a minute.";
}

async function fetchBytes(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url}: ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

$("play").addEventListener("click", async () => {
  $("play").disabled = true;
  $("play").textContent = "Running...";
  $("steps").replaceChildren();
  $("story-note").textContent = "Live. Creating two throwaway accounts first, about 20 seconds.";
  setWire(null);
  try {
    const [reviewedWasm, replacementWasm] = await Promise.all(
      [reviewedUrl, replacementUrl].map(fetchBytes),
    );
    for await (const step of playStory(testnet, { tripwire, reviewedWasm, replacementWasm })) {
      showStep(step);
      setWire(step.id);
      $("story-note").textContent = "Live. Each step appears after the ledger confirms it.";
    }
    $("story-note").textContent = "Done. These transactions were made just now, from your browser.";
  } catch (error) {
    $("story-note").replaceChildren(
      element("span", `The live run stopped: ${error.message}. Please try again.`, {
        class: "error",
      }),
    );
  } finally {
    $("play").disabled = false;
    $("play").textContent = "Run it again";
  }
});

/* ---- The passport ---- */

const KIND = {
  wasm: "Its own code. Whether it can be replaced depends on that code.",
  reference: "A reference: another contract decides which code runs here (CAP-85).",
  asset: "A built-in Stellar asset contract. It has no replaceable code.",
};

function sourceText({ repo, attested }) {
  if (!repo) return "The code does not name a source repository.";
  if (attested === null) return `Names github.com/${repo}. GitHub did not answer, so not checked.`;
  return attested
    ? `github.com/${repo} published a build attestation for this exact code (SEP-55). Its signature is not checked here.`
    : `Names github.com/${repo}, but GitHub has no attestation for this code.`;
}

const VERDICT = {
  Unchanged: ["ok", "Same code the payer approved"],
  Changed: ["tripped", "The code changed after the payer approved it"],
  NotApproved: ["", "This payer has not approved this contract"],
};

function showPassport(passport, approval) {
  const [state, title] = approval ? VERDICT[approval.status] : ["", "Contract found"];
  const list = document.createElement("dl");
  const row = (name, value) => {
    const cell = element("dd", "");
    cell.append(value);
    list.append(element("dt", name), cell);
  };
  row("Contract", link(passport.contractId, `contract/${passport.contractId}`));
  row("Type", KIND[passport.kind]);
  if (passport.wasmHash) {
    row("Code running now", element("code", passport.wasmHash));
    if (approval?.approved) row("Code approved", element("code", approval.approved));
    row("Source", sourceText(passport));
  }
  $("passport").className = state;
  $("passport").replaceChildren(element("h3", title), list);
}

async function readApproval(owner, contractId) {
  const report = await testnet.read(
    tripwire,
    "check",
    args.address(owner),
    args.address(contractId),
  );
  return { status: report.status[0], approved: report.approved && toHex(report.approved) };
}

let latestCheck = 0;

$("check").addEventListener("submit", async (event) => {
  event.preventDefault();
  const thisCheck = ++latestCheck;
  const outdated = () => thisCheck !== latestCheck;
  const form = new FormData(event.target);
  const contractId = form.get("contract").trim();
  const owner = form.get("owner").trim();
  const button = event.target.querySelector("button");
  button.disabled = false;
  const fail = (message) => {
    $("passport").className = "";
    $("passport").replaceChildren(element("p", message, { class: "error" }));
  };
  if (!StrKey.isValidContract(contractId)) {
    return fail("This is not a contract address. It starts with C and has 56 characters.");
  }
  if (owner && !StrKey.isValidEd25519PublicKey(owner) && !StrKey.isValidContract(owner)) {
    return fail("The payer address is not valid. It starts with G or C and has 56 characters.");
  }
  button.disabled = true;
  try {
    const [passport, approval] = await Promise.all([
      readPassport(testnet.server, contractId),
      owner ? readApproval(owner, contractId) : null,
    ]);
    if (!outdated()) showPassport(passport, approval);
  } catch (error) {
    if (!outdated()) fail(`Could not read this contract on testnet: ${error.message}`);
  } finally {
    if (!outdated()) button.disabled = false;
  }
});

function offerExample({ contractId, owner }, text) {
  const button = element("button", text, { type: "button", class: "example" });
  button.addEventListener("click", () => {
    $("check").elements.contract.value = contractId;
    $("check").elements.owner.value = owner;
    $("check").requestSubmit();
  });
  $("examples").append(button);
}

showRecorded();
offerExample(examples.swapped, "Try a shop that swapped its code");
offerExample(examples.reapproved, "Try one that was approved again");
