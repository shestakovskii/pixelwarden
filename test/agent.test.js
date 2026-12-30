import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { Keypair } from "@stellar/stellar-sdk";
import { hider } from "../src/agent.js";

const keys = Keypair.random();
const heard = []; // every message of the server, as it came
let client;
let shops;

/** A real client talks to a real process: JSON-RPC over its standard input and output. */
before(async () => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL("../testing/agent-on-fake.js", import.meta.url))],
    env: { FAKE_KEY: keys.secret() },
    stderr: "pipe",
  });
  const told = new Promise((resolve) => {
    let text = "";
    transport.stderr.on("data", (part) => {
      text += part;
      const line = text.split("\n").find((each) => each.startsWith("{") && each.trimEnd().endsWith("}"));
      if (line) resolve(JSON.parse(line));
    });
  });
  client = new Client({ name: "test", version: "0.0.0" });
  await client.connect(transport);
  const { onmessage } = transport;
  transport.onmessage = (message, extra) => {
    heard.push(JSON.stringify(message));
    onmessage(message, extra);
  };
  shops = await told;
});
after(() => client?.close());

async function call(name, input) {
  const { content, isError = false } = await client.callTool({ name, arguments: input });
  let data = content[0].text;
  try {
    data = JSON.parse(data);
  } catch {
    // The library itself says in words what is wrong with the input.
  }
  return { data, isError };
}

test("an agent can look, check and pay, and nothing else", async () => {
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(({ name }) => name).sort(), ["check", "look", "pay"]);
  for (const { name, annotations } of tools) assert.equal(annotations.readOnlyHint, name !== "pay");
  for (const name of ["approve", "set_limits", "sign"]) assert.equal((await call(name, {})).isError, true, name);
});

test("look and check tell what the ledger says", async () => {
  const look = await call("look", { contract: shops.good });
  assert.equal(look.data.code_hash, "aa".repeat(32));
  assert.equal(look.data.code_can_be_replaced, true);
  const check = await call("check", { contract: shops.good });
  assert.equal(check.data.status, "Unchanged");
  assert.deepEqual([check.data.limits.one_payment, check.data.limits.one_day], ["5 XLM", "8 XLM"]);
  assert.equal((await call("check", { contract: shops.swapped })).data.status, "Changed");
});

test("pay: only approved code, only within a daily limit", async () => {
  const pay = async (contract, amount) => (await call("pay", { contract, amount })).data;
  assert.equal((await pay(shops.swapped, "1")).reason, "CodeChanged");
  assert.equal((await pay(shops.unlimited, "1")).reason, "NoDailyLimit");
  assert.equal((await pay(shops.noDay, "1")).reason, "NoDailyLimit", "a limit for one payment is not enough");
  assert.equal((await pay(shops.good, "0")).reason, "InvalidAmount");
  assert.equal((await pay(shops.good, "6")).reason, "OverPaymentLimit");
  const paid = await pay(shops.good, "4.5");
  assert.equal(paid.paid, true);
  assert.match(paid.transaction, /^https:\/\/ledger\.example\/tx/);
});

test("two payments at once are made one after the other, and the day limit counts both", async () => {
  const answers = await Promise.all(["3", "3"].map((amount) => call("pay", { contract: shops.good, amount })));
  assert.deepEqual(answers.map(({ data }) => data.reason ?? "paid"), ["paid", "OverDayLimit"]);
});

test("no answer holds the key, whoever repeats it", async () => {
  const secret = keys.secret();
  const seed = Buffer.from(keys.rawSecretKey());
  for (const form of [secret, secret.toLowerCase(), seed.toString("hex"), seed.toString("base64"), seed.toString("base64url"), Buffer.from(secret).toString("base64"), encodeURIComponent(seed.toString("base64"))]) {
    await call(form, { contract: shops.good });
    await call("look", { contract: form });
    await call("pay", { contract: shops.good, amount: form.slice(0, 24) });
    assert.ok(!hider(keys)(`a ${form} b`).includes(form), form.length);
  }
  const failed = await call("look", { contract: shops.stranger });
  assert.equal(failed.isError, true);
  assert.equal(failed.data.error, "lost [hidden]");
  assert.ok(heard.length > 20);
  const all = heard.join("\n");
  for (const form of [secret, seed.toString("hex"), seed.toString("base64"), seed.toString("base64url")]) assert.ok(!all.toLowerCase().includes(form.toLowerCase()));
  assert.ok(!/S[A-D][A-Z2-7]{54}/.test(all));
});

test("a payment without an answer is an error that warns against paying again", async () => {
  const { data, isError } = await call("pay", { contract: shops.silent, amount: "1" });
  assert.equal(isError, true);
  assert.match(data.error, /ab12 may have been sent/);
  assert.match(data.warning, /not certain whether anything was paid/);
});
