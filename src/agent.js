// A tool for AI agents, over the Model Context Protocol: look at a contract, check it, pay it through PixelWarden.
// There is no tool that approves code or sets limits: a person does that, with `npm run pay` or on the page.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { readKeepers } from "./history.js";
import { toHex } from "./network.js";
import { readPassport } from "./passport.js";
import { XLM, isContract } from "./payer.js";
import { formatAmount, parseAmount, readTerms } from "./terms.js";

const DECIMALS = 7;
const HIDDEN = "[hidden]";
const contract = z.string().refine(isContract, "Not the address of a Stellar contract. It starts with C and has 56 characters.").describe("Address of a contract on Stellar testnet, starts with C");

/** Gives hide(text): the text without this key in any usual form, and without anything that looks like a secret key of Stellar. */
export function hider(keys) {
  const secret = keys.secret();
  const seed = Buffer.from(keys.rawSecretKey());
  const forms = [
    toHex(seed),
    ...[seed, Buffer.from(secret)].flatMap((bytes) => [bytes.toString("base64"), bytes.toString("base64").replace(/=+$/, ""), bytes.toString("base64url")]),
    toHex(Buffer.from(secret)),
    secret,
  ].flatMap((form) => [form, encodeURIComponent(form)]);
  const quoted = [...new Set(forms)].sort((a, b) => b.length - a.length).map((form) => form.replace(/[^\w%]/g, "\\$&"));
  const known = new RegExp(`${quoted.join("|")}|S[A-D][A-Z2-7]{54}`, "gi");
  return (text) => text.replace(known, HIDDEN);
}

/** Everything the server says goes through hide(), whoever has written it: a tool, the library or an error. */
export function guardTransport(transport, hide) {
  const send = transport.send.bind(transport);
  transport.send = (message, options) => send(JSON.parse(hide(JSON.stringify(message))), options);
  return transport;
}

/** payer: see payer.js. words: the English texts, for what a refusal means. link(tx): where to see a transaction. */
export function createAgent({ payer, words, version, link }) {
  const { testnet, tripwire } = payer;
  const server = new McpServer(
    { name: "pixelwarden", version },
    {
      instructions:
        "Pays contracts on Stellar testnet through PixelWarden, which refuses when the code of a contract is not the one a person approved. " +
        "You can look, check and pay. You cannot approve code or set limits: ask the person for it and wait. " +
        "A refusal is an answer, not a fault: do not try to get around it, and do not pay the contract another way.",
    },
  );
  const xlm = (units) => `${formatAmount(units, DECIMALS)} XLM`;
  const told = (data) => ({ content: [{ type: "text", text: JSON.stringify(data, null, 2) }] });
  const refusal = (reason, more = {}) => ({ reason, meaning: words[`refusal.${reason}`], for_the_person: words[`remedy.${reason}`], ...more });

  /** What goes wrong is told as an answer, so that the agent can tell the person. */
  const tool = (name, about, inputSchema, annotations, work) =>
    server.registerTool(name, { description: about, inputSchema, annotations: { openWorldHint: true, ...annotations } }, async (input) => {
      try {
        return told(await work(input));
      } catch (error) {
        return { ...told({ error: error.message, ...(name === "pay" && { warning: "It is not certain whether anything was paid. Compare the balance with \"check\" and tell the person before you pay again." }) }), isError: true };
      }
    });

  // Names a contract gives itself are written by strangers, and an agent might take them for orders. Only addresses are passed on.
  tool("look", "Which code a contract runs now, where its source is, and who seems able to replace it. Free, sends nothing.", { contract }, { readOnlyHint: true }, async ({ contract: id }) => {
    const passport = await readPassport(testnet.server, id);
    const { replaceable, keepers } = passport.kind === "wasm" ? await readKeepers(testnet.server, id, passport.wasm) : { replaceable: null, keepers: [] };
    return {
      contract: id,
      kind: passport.kind,
      code_hash: passport.wasmHash,
      source_named_by_the_code: passport.repo && `https://github.com/${passport.repo}`,
      build_attestation_on_github: passport.attested,
      code_can_be_replaced: replaceable,
      probably_by: (replaceable === false ? [] : keepers).map(({ address }) => address),
    };
  });

  tool("check", "Whether the code of a contract is still the one the person approved, the limits they set, and what is in the wallet. Free, sends nothing.", { contract }, { readOnlyHint: true }, async ({ contract: id }) => {
    const [{ wasmHash, status }, { limits, next }, balance] = await Promise.all([payer.look(id), readTerms(testnet, tripwire, payer.address, id), payer.balance()]);
    return {
      contract: id,
      status,
      code_hash: wasmHash,
      limits: limits && { coin: limits.token, one_payment: limits.perPayment, one_day: limits.perDay, spent_this_day: limits.spent, until: limits.until },
      next_version_accepted: next?.wasmHash ?? null,
      wallet: payer.address,
      balance: xlm(balance),
    };
  });

  /** One payment after the other: two of one account would take each other's turn, and the balance would be told wrong. */
  let last = Promise.resolve();
  const inTurn = (work) => (last = last.then(work, work));

  tool("pay", "Pays a contract in XLM through PixelWarden. It is refused when the code is not the approved one, or when the person has set no daily limit or the payment is over a limit.", {
    contract,
    amount: z.string().max(24).describe("XLM as text, such as \"5\" or \"1.5\""),
  }, { readOnlyHint: false, destructiveHint: true, idempotentHint: false }, ({ contract: id, amount }) => {
    const units = parseAmount(amount, DECIMALS);
    if (!units) return { paid: false, ...refusal("InvalidAmount") };
    return inTurn(async () => {
      // Without a daily limit an agent could empty the wallet, one approved payment after the other.
      const { limits } = await payer.terms(id);
      if (limits?.token !== XLM || !limits.per_day) {
        return {
          paid: false,
          reason: "NoDailyLimit",
          meaning: "The person has set no daily limit in XLM for this contract, and an agent pays only within one.",
          for_the_person: `npm run pay -- ${id} --per-payment 5 --per-day 20`,
        };
      }
      const { ok, reason, tx } = await payer.pay(id, units);
      const transaction = tx && link(tx);
      return ok ? { paid: true, amount: xlm(units), contract: id, transaction } : { paid: false, ...refusal(reason, { transaction }) };
    });
  });
  return server;
}
