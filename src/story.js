import { Asset, Contract, Keypair } from "@stellar/stellar-sdk";
import { TESTNET, args, failureReason, fromHex, toHex, tripwireErrorName } from "./network.js";
import { readCode } from "./passport.js";

const XLM = 10_000_000n;
const AMOUNT = 5n * XLM;

function expect(condition, message) {
  if (!condition) throw new Error(`The story did not go as promised: ${message}`);
}

const call = (contractId, method, ...params) => new Contract(contractId).call(method, ...params);

/**
 * Plays the whole story on testnet with throwaway accounts and yields each step
 * once the ledger has confirmed it. Runs both in Node and in the browser.
 * `reviewedWasm` and `replacementWasm` are the demo payee before and after the swap.
 * `beforeSwap` is awaited before the owner swaps the code: on the page the visitor gives the word.
 */
export async function* playStory(testnet, { tripwire, reviewedWasm, replacementWasm, beforeSwap = () => {} }) {
  const token = Asset.native().contractId(TESTNET.passphrase);
  const payer = Keypair.random();
  const admin = Keypair.random();
  const owner = args.address(payer.publicKey());

  await Promise.all(
    [payer, admin].map((key) => testnet.fund(key.publicKey())),
  );
  const reviewed = await testnet.uploadWasm(admin, reviewedWasm);
  const replacement = await testnet.uploadWasm(admin, replacementWasm);
  const { hash: deployTx, contractId: target } = await testnet.deploy(admin, reviewed.wasmHash, [
    args.address(admin.publicKey()),
  ]);
  const payee = args.address(target);

  const approve = (hash) => call(tripwire, "approve", owner, payee, args.bytes(hash));
  const pay = () =>
    call(tripwire, "guarded_transfer", owner, args.address(token), payee, args.i128(AMOUNT));
  const received = () => testnet.read(token, "balance", payee);

  yield { id: "ready", tx: deployTx, target, payer: payer.publicKey() };

  const approved = await readCode(testnet.server, target);
  let sent = await testnet.send(payer, approve(fromHex(approved.wasmHash)));
  yield { id: "approved", tx: sent.hash, wasmHash: approved.wasmHash };

  sent = await testnet.send(payer, pay());
  expect((await received()) === AMOUNT, "the first payment did not arrive");
  yield { id: "paid", tx: sent.hash };

  await beforeSwap();
  // Signed while the approved code still runs, sent after the swap.
  const signedBeforeSwap = await testnet.sign(payer, pay());

  sent = await testnet.send(admin, call(target, "upgrade", args.bytes(replacement.wasmHash)));
  const running = await readCode(testnet.server, target);
  expect(running.wasmHash === toHex(replacement.wasmHash), "the code was not replaced");
  yield { id: "swapped", tx: sent.hash, wasmHash: running.wasmHash };

  // The same 5 XLM three ways: signed before the swap, signed after it, and as everybody pays.
  const refused = await testnet.submit(signedBeforeSwap);
  expect(refused.status === "FAILED", "the payment went through after the swap");
  const reason = failureReason(refused.result);
  expect(reason === "CodeChanged", `the ledger refused with ${reason}, not CodeChanged`);
  expect((await received()) === AMOUNT, "money moved after the swap");
  yield { id: "refused", tx: refused.hash, reason, lane: "before" };

  const early = await testnet.sign(payer, pay()).then(
    () => null,
    (error) => tripwireErrorName(error.message),
  );
  expect(early === "CodeChanged", `a new payment ended with ${early}, not CodeChanged`);
  yield { id: "refusedEarly", tx: null, reason: early, lane: "guarded" };

  // The same 5 XLM without PixelWarden: nothing compares the code, so they go through.
  sent = await testnet.send(payer, call(token, "transfer", owner, payee, args.i128(AMOUNT)));
  expect((await received()) === 2n * AMOUNT, "the plain payment did not arrive");
  yield { id: "plain", tx: sent.hash, lane: "plain" };

  sent = await testnet.send(payer, approve(fromHex(running.wasmHash)));
  yield { id: "reapproved", tx: sent.hash, wasmHash: running.wasmHash };

  sent = await testnet.send(payer, pay());
  expect((await received()) === 3n * AMOUNT, "the payment after re-approval did not arrive");
  yield { id: "paidAgain", tx: sent.hash };
}

/** One plain sentence per step, shared by the command line and the page. */
export const STORY_TEXT = {
  ready: "A shop's contract goes live, and a payer gets a test account.",
  approved: "The payer reviews the shop's code and approves it once.",
  paid: "The payer sends 5 XLM through PixelWarden. It arrives.",
  swapped: "The shop's admin swaps the code. The address stays the same.",
  refused: "A payment signed before the swap reaches the ledger and is refused. No money moves.",
  refusedEarly: "A new payment is refused before it is even sent.",
  plain: "A payment without PixelWarden goes straight to the shop with the swapped code. 5 XLM are gone.",
  reapproved: "The payer looks at the new code and chooses to approve it.",
  paidAgain: "Payments work again.",
};
