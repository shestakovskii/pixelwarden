import { Asset, Contract, Keypair } from "@stellar/stellar-sdk";
import { TESTNET, args, toHex, tripwireErrorName } from "./network.js";

const XLM = 10_000_000n;
const DEPOSIT = 5n * XLM;
const PER_PAYMENT = 5n * XLM;
const PER_DAY = 8n * XLM;

function expect(condition, message) {
  if (!condition) throw new Error(`The rules did not hold: ${message}`);
}
const call = (contractId, method, ...params) => new Contract(contractId).call(method, ...params);

/**
 * The payer's own rules on testnet: a guarded deposit into a vault, limits for one payment and for one day, and
 * the next version of the vault's code accepted before it is there. Yields each step once the ledger has confirmed it.
 * `vaultWasm` and `nextWasm` are the vault's code before and after the change that was announced.
 */
export async function* playRules(testnet, { tripwire, vaultWasm, nextWasm }) {
  const token = Asset.native().contractId(TESTNET.passphrase);
  const [payer, admin] = [Keypair.random(), Keypair.random()];
  const owner = args.address(payer.publicKey());
  await Promise.all([payer, admin].map((key) => testnet.server.fundAddress(key.publicKey())));

  const reviewed = await testnet.uploadWasm(admin, vaultWasm);
  const next = await testnet.uploadWasm(admin, nextWasm);
  const { hash: deployTx, contractId: vault } = await testnet.deploy(admin, reviewed.wasmHash, [
    args.address(admin.publicKey()),
    args.address(token),
  ]);
  const target = args.address(vault);
  const held = () => testnet.read(token, "balance", target);
  const deposit = (amount) =>
    call(tripwire, "guarded_call", owner, target, args.symbol("deposit"), args.list(owner, args.i128(amount)));
  const pay = (amount) => call(tripwire, "guarded_transfer", owner, args.address(token), target, args.i128(amount));
  /** The name of the error with which the contract refuses, before anything is sent. */
  const refusal = (operation) =>
    testnet.sign(payer, operation).then(
      () => null,
      (error) => tripwireErrorName(error.message),
    );

  yield { id: "ready", tx: deployTx, target: vault, payer: payer.publicKey() };

  const limits = args.limits({ token, perPayment: PER_PAYMENT, perDay: PER_DAY });
  let sent = await testnet.send(payer, call(tripwire, "set_limits", owner, target, limits));
  yield { id: "limited", tx: sent.hash };

  sent = await testnet.send(payer, call(tripwire, "approve", owner, target, args.bytes(reviewed.wasmHash)));
  yield { id: "approved", tx: sent.hash, wasmHash: toHex(reviewed.wasmHash) };

  sent = await testnet.send(payer, deposit(DEPOSIT));
  expect((await testnet.read(vault, "credit", owner)) === DEPOSIT, "the vault gave no credit");
  yield { id: "deposited", tx: sent.hash };

  let reason = await refusal(deposit(6n * XLM));
  expect(reason === "OverPaymentLimit", `6 XLM at once ended with ${reason}`);
  yield { id: "overPayment", tx: null, reason };

  reason = await refusal(deposit(4n * XLM));
  expect(reason === "OverDayLimit", `9 XLM in one day ended with ${reason}`);
  yield { id: "overDay", tx: null, reason };

  sent = await testnet.send(payer, call(tripwire, "approve_next", owner, target, args.bytes(next.wasmHash), args.u64(0n)));
  yield { id: "nextApproved", tx: sent.hash, wasmHash: toHex(next.wasmHash) };

  sent = await testnet.send(admin, call(vault, "upgrade", args.bytes(next.wasmHash)));
  yield { id: "changed", tx: sent.hash, wasmHash: toHex(next.wasmHash) };

  sent = await testnet.send(payer, pay(1n * XLM));
  expect((await held()) === 6n * XLM, "the payment to the next version did not arrive");
  const { status } = await testnet.read(tripwire, "check", owner, target);
  expect(status[0] === "Unchanged", `the next version is ${status[0]} after the payment`);
  yield { id: "nextAccepted", tx: sent.hash };
}

/** One plain sentence per step, shared by the command line and the page. */
export const RULES_TEXT = {
  ready: "A vault goes live, and a payer gets a test account.",
  limited: "The payer sets limits for it: 5 XLM in one payment, 8 XLM in one day.",
  approved: "The payer reviews the vault's code and approves it once.",
  deposited: "A deposit of 5 XLM through PixelWarden. The vault credits it to the payer.",
  overPayment: "6 XLM at once are refused: more than the limit of one payment.",
  overDay: "4 XLM more are refused: 9 XLM would be over the limit of the day.",
  nextApproved: "The vault announces its next version. The payer reviews it and accepts it in advance.",
  changed: "The admin puts the announced version in place.",
  nextAccepted: "1 XLM arrives without a new approval, because this version was accepted.",
};
