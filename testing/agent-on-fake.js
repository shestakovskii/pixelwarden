// The server for agents on the false testnet, as a program of its own: test/agent.test.js talks to it over its standard input and output.
import { readFile } from "node:fs/promises";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { Keypair } from "@stellar/stellar-sdk";
import { createAgent, guardTransport, hider } from "../src/agent.js";
import { UnsureError } from "../src/network.js";
import { Payer, XLM } from "../src/payer.js";
import { createShops } from "../src/trial.js";
import { FakeNetwork, TRIPWIRE } from "./fake-network.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url));
const keys = Keypair.fromSecret(process.env.FAKE_KEY);
const network = new FakeNetwork({ wasm: await read("wasm/demo_till.wasm") });
await network.fund(keys.publicKey());
const payer = new Payer(network, TRIPWIRE, keys);
const open = createShops(network, { reviewedWasm: "a", replacementWasm: "b" });
const [good, swapped, unlimited, stranger, noDay, silent] = [await open(), await open(), await open(), await open(), await open(), await open()];
for (const shop of [good, swapped, unlimited, noDay, silent]) await payer.approve(shop.address, shop.wasmHash);
const LIMITS = { perPayment: 50_000_000n, perDay: 80_000_000n };
for (const shop of [good, swapped, stranger, silent]) await payer.setLimits(shop.address, LIMITS);
await payer.setLimits(noDay.address, { perPayment: 50_000_000n, perDay: null });
const { pay } = payer;
payer.pay = (target, ...rest) => (target === silent.address ? Promise.reject(new UnsureError("ab12")) : pay.call(payer, target, ...rest));
await swapped.swap();
network.failure = { at: stranger.address, message: `lost ${keys.secret()}` }; // whoever asks for its code hears the key

const words = JSON.parse(await read("web/ui/i18n/locales/en.json"));
const agent = createAgent({ payer, words, version: "0.0.0", link: (tx) => `https://ledger.example/${tx}` });
await agent.connect(guardTransport(new StdioServerTransport(), hider(keys)));
console.error(JSON.stringify({ good: good.address, swapped: swapped.address, unlimited: unlimited.address, stranger: stranger.address, noDay: noDay.address, silent: silent.address, coin: XLM }));
