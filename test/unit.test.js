import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { TESTNET, Testnet, createPace, failureReason, fromHex, readAccount, refusalOf, retryBusy, toHex, tripwireErrorName } from "../src/network.js";
import { hasAttestation, parseSourceRepo, readMeta } from "../src/passport.js";
import { failure } from "../web/ui/failure.js";
import { LARGEST_WASM, fingerprint } from "../src/wasm-file.js";
import { Watcher, postWebhook } from "../src/watcher.js";

const answer = (status, body) => async () => new Response(JSON.stringify(body), { status });

test("hex survives a round trip and bad hex is rejected", () => {
  assert.equal(toHex(fromHex("00ff10")), "00ff10");
  assert.throws(() => fromHex("xyz"));
});

test("a contract error number becomes a name", () => {
  assert.equal(tripwireErrorName("HostError: Error(Contract, #2)"), "CodeChanged");
  assert.equal(tripwireErrorName("Error(Contract, #99)"), null);
  assert.equal(tripwireErrorName("Error(Budget, ExceededLimit)"), null);
});

test("a busy server is asked again, other errors are not hidden", async () => {
  let calls = 0;
  const busyTwice = async () => {
    if (++calls < 3) throw { code: -32004, message: "queue full" };
    return "ok";
  };
  assert.equal(await retryBusy(busyTwice, { delay: 1 }), "ok");
  assert.equal(calls, 3);

  calls = 0;
  const broken = async () => {
    calls++;
    throw new Error("bad request");
  };
  await assert.rejects(retryBusy(broken, { delay: 1 }), /bad request/);
  assert.equal(calls, 1);
});

test("a crowded faucet is asked again, an account that is there already is enough", async () => {
  const testnet = new Testnet();
  const refusing = (errors, there = false) => {
    let calls = 0;
    testnet.server = {
      getNetwork: async () => ({ friendbotUrl: "https://faucet" }),
      fundAddress: async () => {
        const error = errors[calls++];
        if (error) throw error;
      },
      getAccount: async () => {
        if (!there) throw new Error("no account");
      },
    };
    return () => calls;
  };
  const refusal = (status) => Object.assign(new Error(`status ${status}`), { response: { status } });

  let calls = refusing([refusal(429), refusal(504), new Error("transaction status NOT_FOUND")]);
  await testnet.fund("G", 1);
  assert.equal(calls(), 4);

  calls = refusing([refusal(504)], true);
  await testnet.fund("G", 1);
  assert.equal(calls(), 1);

  calls = refusing(Array(9).fill(new Error("timeout of 20000 ms exceeded")));
  await assert.rejects(testnet.fund("G", 1), /timeout of/);
  assert.equal(calls(), 2);

  calls = refusing([refusal(400)]);
  await assert.rejects(testnet.fund("G", 1), /status 400/);
  assert.equal(calls(), 1);

  calls = refusing(Array(9).fill(refusal(503)));
  await assert.rejects(testnet.fund("G", 1), /status 503/);
  assert.equal(calls(), 5);
});

test("metadata is read from a real contract file", async () => {
  const wasm = await readFile(new URL("../wasm/tripwire.wasm", import.meta.url));
  const meta = await readMeta(wasm);
  assert.match(meta.rssdkver, /^30\./);
});

test("only github repositories in the SEP-55 form are accepted", () => {
  assert.equal(parseSourceRepo("github:stellar/soroban-examples"), "stellar/soroban-examples");
  for (const bad of [undefined, "", "stellar/x", "github:a/b/c", "github:a/b?x=1", "github:a/.", "github:a/..", `github:a/${"b".repeat(101)}`, `github:${"a".repeat(40)}/b`]) {
    assert.equal(parseSourceRepo(bad), null);
  }
});

test("an unanswered attestation question is 'unknown', not 'no'", async () => {
  assert.equal(await hasAttestation("a/b", "00", answer(200, { attestations: [{}] })), true);
  assert.equal(await hasAttestation("a/b", "00", answer(200, { attestations: [] })), false);
  assert.equal(await hasAttestation("a/b", "00", answer(404, {})), false);
  assert.equal(await hasAttestation("a/b", "00", answer(403, {})), null);
  const notJson = async () => new Response("<html>", { status: 200 });
  assert.equal(await hasAttestation("a/b", "00", notJson), null);
  const offline = async () => {
    throw new TypeError("offline");
  };
  assert.equal(await hasAttestation("a/b", "00", offline), null);
});

function watcherFor(hashes, notify) {
  const read = async () => {
    const next = hashes.shift();
    if (next instanceof Error) throw next;
    return { wasmHash: next };
  };
  return new Watcher({ contracts: ["C1"], notify, read, log: () => {} });
}

test("the watcher reports a change once and survives a network error", async () => {
  const seen = [];
  const watcher = watcherFor(["a", "a", new Error("offline"), "b", "b"], async (c) => seen.push(c));
  for (let i = 0; i < 5; i++) await watcher.round();
  assert.deepEqual(seen, [{ contractId: "C1", before: "a", after: "b" }]);
});

test("a change is reported again if the first delivery failed", async () => {
  let deliveries = 0;
  const watcher = watcherFor(["a", "b", "b", "b"], async () => {
    if (++deliveries === 1) throw new Error("webhook is down");
  });
  for (let i = 0; i < 4; i++) await watcher.round();
  assert.equal(deliveries, 2);
});

test("a webhook that answers with an error counts as a failed delivery", async () => {
  const change = { contractId: "C1", before: "a", after: "b" };
  await postWebhook("https://example.com", change, answer(200, {}));
  await assert.rejects(postWebhook("https://example.com", change, answer(500, {})), /500/);
});

const deployments = JSON.parse(await readFile(new URL("../deployments.json", import.meta.url), "utf8"));

test("a contract file gets the same fingerprint that the network keeps", async () => {
  const wasm = await readFile(new URL("../wasm/tripwire.wasm", import.meta.url));
  assert.equal(await fingerprint(new Blob([wasm])), deployments.wasmHash);
});

test("the reason is the error of the call that was sent, not one of its target", () => {
  const event = (contractCode) => ({
    event: { body: { v0: { topics: [{ type: "scvSymbol" }, { type: "scvError", error: { type: "sceContract", contractCode } }] } } },
  });
  assert.equal(failureReason({ diagnosticEventsXdr: [event(2), event(6)] }), "TargetFailed");
  assert.equal(failureReason({ diagnosticEventsXdr: [event(2), event(2)] }), "CodeChanged");
  assert.equal(failureReason({}), null);
});

test("a silent network is told in words, any other reason as it is", () => {
  assert.deepEqual(failure("check.failed", new TypeError("Failed to fetch")), ["error.network"]);
  const nothing = new Error("Stellar RPC: Could not obtain contract instance from server");
  assert.deepEqual(failure("check.failed", nothing), ["error.noContract"]);
  assert.deepEqual(failure("story.failed", nothing), ["story.failed", { reason: nothing.message }]);
  assert.deepEqual(failure("check.failed", new Error("Bad hash")), ["check.failed", { reason: "Bad hash" }]);
});

test("a refusal is only what the contract says, a missing account only what the ledger says", async () => {
  assert.equal(await refusalOf(Promise.resolve()), null);
  assert.equal(await refusalOf(Promise.reject(new Error("Error(Contract, #2)"))), "CodeChanged");
  await assert.rejects(refusalOf(Promise.reject(new Error("timeout of 20000 ms exceeded"))), /timeout of/);
  const address = "GDUGTFHYAMBM4RDY4FJZ2FHQBM4YFEKNKORFA6NVR2CV4MZQWGVGV3YT";
  const failing = (words) => ({ getLedgerEntry: async () => { throw new Error(words); } });
  await assert.rejects(readAccount(failing("failed to find an entry for key AAAA"), address), /Account not found/);
  await assert.rejects(readAccount(failing("timeout of 20000 ms exceeded"), address), /timeout of/);
});

test("a server that accepts the question and never answers is given up", async (context) => {
  context.mock.method(globalThis, "fetch", (_, { signal } = {}) => new Promise((_, reject) => signal?.addEventListener("abort", () => reject(signal.reason))));
  const alive = setTimeout(() => {}, 5000); // the library's own clock does not keep the test running
  const { server } = new Testnet({ ...TESTNET, patience: 30 });
  const error = await Promise.race([server.getHealth().catch((reason) => reason), new Promise((done) => setTimeout(done, 2000))]);
  clearTimeout(alive);
  assert.deepEqual(failure("check.failed", error), ["error.network"]);
  assert.ok(TESTNET.patience > 0);
});

test("a server that begins an answer and never ends it is given up", async (context) => {
  const stalled = (signal) => new ReadableStream({ start: (body) => signal.addEventListener("abort", () => body.error(signal.reason)) });
  context.mock.method(globalThis, "fetch", async (_, { signal }) => new Response(stalled(signal)));
  const alive = setTimeout(() => {}, 5000);
  const { server } = new Testnet({ ...TESTNET, patience: 30 });
  const error = await Promise.race([server.getHealth().catch((reason) => reason), new Promise((done) => setTimeout(done, 2000))]);
  clearTimeout(alive);
  assert.deepEqual(failure("check.failed", error), ["error.network"]);
});

test("a file that cannot be a contract is refused", async () => {
  await assert.rejects(fingerprint(new Blob(["<html></html>"])), { code: "notWasm" });
  await assert.rejects(fingerprint(new Blob([])), { code: "notWasm" });
  await assert.rejects(fingerprint(new Blob([new Uint8Array(LARGEST_WASM + 1)])), { code: "large" });
});

test("a server that takes only so many questions is not asked more", async () => {
  const turn = createPace({ most: 3, per: 120 });
  const begun = Date.now();
  const times = await Promise.all(Array.from({ length: 7 }, () => turn().then(() => Date.now() - begun)));
  assert.ok(times[2] < 100, `the first three wait for nobody: ${times}`);
  assert.ok(times[3] >= 110 && times[6] >= 230, `the others wait for their turn: ${times}`);
});
