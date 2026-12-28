/** A guarded deposit on Stellar testnet, before and after the vault's code is swapped: npm run demo:vault */
import { readFile } from "node:fs/promises";
import { Asset, Contract, Keypair, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { TESTNET, Testnet, args, failureReason } from "../src/network.js";

const AMOUNT = 50_000_000n; // 5 XLM
const file = (path) => readFile(new URL(`../${path}`, import.meta.url));
const { tripwire } = JSON.parse(await file("deployments.json"));
const testnet = new Testnet();
const token = Asset.native().contractId(TESTNET.passphrase);
const [payer, admin] = [Keypair.random(), Keypair.random()];

function expect(condition, message) {
  if (!condition) throw new Error(`The deposit did not go as promised: ${message}`);
}
const say = (text, tx) => console.log(`${text}\n   ${TESTNET.explorer}/tx/${tx}`);
const call = (contractId, method, ...params) => new Contract(contractId).call(method, ...params);

console.log(`PixelWarden contract ${tripwire}\nPreparing throwaway testnet accounts...`);
await Promise.all([payer, admin].map((key) => testnet.server.fundAddress(key.publicKey())));
const { wasmHash } = await testnet.uploadWasm(admin, await file("wasm/demo_vault.wasm"));
const other = await testnet.uploadWasm(admin, await file("wasm/demo_till_swapped.wasm"));
const { contractId: vault, hash } = await testnet.deploy(admin, wasmHash, [
  args.address(admin.publicKey()),
  args.address(token),
]);
say(`1. A vault goes live: ${vault}`, hash);

const [owner, target] = [args.address(payer.publicKey()), args.address(vault)];
const deposit = () =>
  call(tripwire, "guarded_call", owner, target, nativeToScVal("deposit", { type: "symbol" }),
    xdr.ScVal.scvVec([owner, args.i128(AMOUNT)]));
const held = () => testnet.read(token, "balance", target);

let sent = await testnet.send(payer, call(tripwire, "approve", owner, target, args.bytes(wasmHash)));
say("2. The payer approves the vault's code once.", sent.hash);

sent = await testnet.send(payer, deposit());
expect((await testnet.read(vault, "credit", owner)) === AMOUNT, "the vault gave no credit");
say("3. A deposit of 5 XLM through PixelWarden. The vault credits it to the payer.", sent.hash);

const signedBeforeSwap = await testnet.sign(payer, deposit());
sent = await testnet.send(admin, call(vault, "upgrade", args.bytes(other.wasmHash)));
say("4. The admin swaps the vault's code.", sent.hash);

const refused = await testnet.submit(signedBeforeSwap);
const reason = failureReason(refused.result);
expect(refused.status === "FAILED" && reason === "CodeChanged", `it ended with ${refused.status}, ${reason}`);
expect((await held()) === AMOUNT, "money moved after the swap");
say(`5. A deposit signed before the swap is refused: ${reason}. No money moves.`, refused.hash);
console.log("\nAll checks passed.");
