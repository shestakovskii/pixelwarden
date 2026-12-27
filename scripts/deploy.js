/** Deploys a fresh Tripwire to testnet and writes its ID to deployments.json. */
import { readFile, writeFile } from "node:fs/promises";
import { Keypair } from "@stellar/stellar-sdk";
import { Testnet, toHex } from "../src/network.js";

const file = (path) => new URL(`../${path}`, import.meta.url);
const testnet = new Testnet();
const deployer = Keypair.random();
await testnet.server.fundAddress(deployer.publicKey());

const upload = await testnet.uploadWasm(deployer, await readFile(file("wasm/tripwire.wasm")));
const deployment = await testnet.deploy(deployer, upload.wasmHash);
const record = {
  network: "testnet",
  tripwire: deployment.contractId,
  wasmHash: toHex(upload.wasmHash),
  uploadTx: upload.hash,
  deployTx: deployment.hash,
};
await writeFile(file("deployments.json"), `${JSON.stringify(record, null, 2)}\n`);
console.log(record);
