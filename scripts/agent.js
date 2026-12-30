/**
 * An MCP server for AI agents, over standard input and output: npm run agent
 * It uses the test wallet that `npm run pay` keeps in .env. Nothing but answers may be printed to standard output.
 */
import { fileURLToPath } from "node:url";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createAgent, guardTransport, hider } from "../src/agent.js";
import { TESTNET } from "../src/network.js";
import { Payer } from "../src/payer.js";
import { readWallet } from "../src/wallet-file.js";
import { readJson, testnet, tripwire } from "./play.js";

try {
  const wallet = await readWallet(fileURLToPath(new URL("../.env", import.meta.url)));
  if (!wallet) throw new Error("There is no test wallet yet. A person makes one with: npm run pay -- <contract>");
  const agent = createAgent({
    payer: new Payer(testnet, tripwire, wallet),
    words: await readJson("web/ui/i18n/locales/en.json"),
    version: (await readJson("package.json")).version,
    link: (tx) => `${TESTNET.explorer}/tx/${tx}`,
  });
  await agent.connect(guardTransport(new StdioServerTransport(), hider(wallet)));
  console.error(`PixelWarden for agents: look, check, pay. Testnet, wallet ${wallet.publicKey()}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
