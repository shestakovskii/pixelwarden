# PixelWarden

**Approve a Stellar contract once. If its owner swaps the code, your transfers to it stop.**

On Stellar, the admin of an upgradeable contract can replace its code while the address stays the
same. The people who pay into it are not asked and usually do not notice. PixelWarden is a small
contract that remembers which code you accepted and refuses to move your money when the code is
different. In the code the contract is called `tripwire`.

It is for people and services that pay into contracts they do not control: shops, escrows,
treasuries. It works with ordinary accounts. The receiving contract does not have to cooperate.

Testnet prototype, not audited. Built for Stellar Hacks: Full Orbit, December 2026.

**[Open the page](https://shestakovskii.github.io/pixelwarden/)** and press "Run it live on testnet". No wallet needed.

![The page: a dark figure made of dust next to the words "They swapped the code. Your money stayed put."](docs/page.png)

![The recorded run: the payment after the swap is refused](docs/refused.png)

## How to run

It takes about five minutes. You need Node 22.12 or newer. No wallet, no keys, no Rust.

```sh
npm ci
npm run demo
```

The script creates throwaway testnet accounts and plays the whole story in about a minute. Every
transaction is printed with a link. You should see:

1. A payer approves a shop contract and pays it 5 XLM. The payment arrives.
2. The shop's admin swaps the code.
3. A payment that was signed before the swap reaches the ledger and **fails** with `CodeChanged`.
   A new payment is refused before it is sent. The shop's balance does not change.
4. The payer approves the new code, and payments work again.

The script checks balances and the exact error code, and stops with an error if anything differs.

The same story runs in the browser:

```sh
npm run web    # then open the address it prints
```

The page can also

- **check any testnet contract**: which code runs there now, and whether it is the code a payer approved;
- **compare it with your own file**: drop the `.wasm` you built or reviewed. The browser computes its
  SHA-256 and compares it with the hash on the ledger. The file is not uploaded anywhere;
- **watch contracts**: "Start free" sets up a warden in three steps (a name, clothes, a first contract).
  He checks every 30 seconds while the page is open and raises an alarm when the code changes. The
  profile keeps the last 35 days and the last 30 events. No e-mail, no password, no server: all of it
  stays in that browser.

![The profile, filled with example data: two watched contracts, one with changed code](docs/profile.png)

## On testnet

| | |
|---|---|
| PixelWarden contract | [`CCAOWXYZH6T4CX3LZ6R3P7XE6AJ5G63YM5NOUPZJKFIEEHSGU4PNGFX3`](https://stellar.expert/explorer/testnet/contract/CCAOWXYZH6T4CX3LZ6R3P7XE6AJ5G63YM5NOUPZJKFIEEHSGU4PNGFX3) |
| Its code (SHA-256 of `wasm/tripwire.wasm`) | `64eb67cdd279419176e49772fda2375bd84cf655e9fe24f05466f5a72f010c92` |
| Payment accepted | [`1e7367d5…`](https://stellar.expert/explorer/testnet/tx/1e7367d5bc517a21a800f438930b6a8e4d18d6df4ae7ace119df0e635e7f41f6) |
| Code swapped | [`1831c921…`](https://stellar.expert/explorer/testnet/tx/1831c921588baf46d64755184353d3ced22a7fb86abc3939c76cf7b606d0b59f) |
| Payment refused | [`901c03a7…`](https://stellar.expert/explorer/testnet/tx/901c03a74444ee6aed05f16cd894179750ad4bf102f122673ca625ee6ffda630) |

## How it works

| Function | What it does |
|---|---|
| `approve(owner, target, reviewed_hash)` | Stores the code hash the owner reviewed. Fails if the target runs anything else at that moment. |
| `guarded_transfer(owner, token, target, amount)` | Reads the target's current hash. Moves the tokens straight from owner to target only if it matches. |
| `check(owner, target)` | Returns the approved hash, the current hash and a verdict. Free to call. |
| `revoke(owner, target)` | Forgets the approval. |

The current hash comes from `Address::executable()` (CAP-68), so the network answers, not a server. If
a contract takes its code from another contract by reference (CAP-85), the resolved hash is compared,
so a change made for a whole fleet at once is caught too. There is a test for this.

The contract has no admin, no upgrade function, and never holds tokens.

### Get told about a swap

```sh
npm run watch -- <contract id> --webhook https://your-webhook
```

The watcher asks for the hash every 10 seconds, prints a line when it changes and posts JSON to the
webhook. If the webhook fails, it tries again on the next round. It remembers hashes only while it runs.

## Limits

- Only transfers sent through PixelWarden are protected. A direct transfer is not checked.
- It makes plain transfers. It does not call functions such as `deposit` on the target, so it does not
  yet fit vaults and lending pools that credit you only through their own function.
- The same hash does not mean the code is safe, and says nothing about the contract's stored data. An
  admin can still change settings that the approved code allows.
- The hash is read during your transfer. If the target itself is higher up in the same call, it can
  still change its code after the check. Start guarded transfers from your own account.
- The token contract is not checked. PixelWarden looks only at the receiver.
- The page shows whether GitHub has a build attestation for the code (SEP-55), but does not verify its
  signature.
- An approval is kept for about 120 days after it was last used. After that the network archives it,
  and the next transaction has to restore it.
- Nobody outside this project uses it yet.

About the page:

- Watched contracts are checked only while the page is open, and are remembered only in that browser.
- The map is a snapshot of the public network from the date shown under it. This prototype itself runs
  on testnet. Your dot is guessed from the browser's time zone.
- The page has seven languages. The translations were made by AI, and native speakers have not checked them.

## Similar work

[Ancla](https://github.com/Psybre/Ancla) pins code inside a smart account,
[Postern](https://github.com/ROHANROOSWELT/Postern) pins it for withdrawals from lending pools, and
[Countersign](https://github.com/mdlog/countersign) lets a contract refuse its own unverified upgrades.
PixelWarden covers a different person: someone with an ordinary account who pays into a contract. No code
was taken from these projects.

## Develop

```sh
npm test                                   # watcher, passport and network helpers
cargo test -p tripwire                     # contract, against real Wasm swaps
stellar contract build --out-dir wasm      # needs Rust, wasm32v1-none and Stellar CLI 30
npm run deploy                             # puts a new contract on testnet, updates deployments.json
```

| Path | |
|---|---|
| `contracts/tripwire` | The contract and its tests |
| `contracts/demo-till`, `contracts/demo-till-swapped` | The demo shop before and after the swap |
| `src` | Story, passport, watcher and network code shared by the scripts and the page |
| `web` | The page. Static, no server |
| `tools` | Makes the clothes of the figure, the flowers behind the page and the map data. Not needed to run anything |
| `wasm` | Built contracts, so that the demo needs no Rust |

## Credits

| What | License |
|---|---|
| [soroban-sdk](https://github.com/stellar/rs-soroban-sdk), [stellar-sdk](https://github.com/stellar/js-stellar-sdk) | Apache-2.0 |
| [three.js](https://github.com/mrdoob/three.js), draws the figure | MIT |
| [Paper Shaders](https://github.com/paper-design/shaders), the liquid metal on the buttons | Apache-2.0 |
| [flag-icons](https://github.com/lipis/flag-icons) | MIT |
| [Pixelify Sans](https://github.com/eifetx/Pixelify-Sans), the pixel font | OFL-1.1 |
| [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono), the text font | OFL-1.1 |
| [Vite](https://github.com/vitejs/vite) | MIT |
| Land shapes: [Natural Earth](https://www.naturalearthdata.com) through [world-atlas](https://github.com/topojson/world-atlas) | public domain, ISC |
| Places of nodes: [Radar](https://radar.withobsrvr.com) by OBSRVR. Only rounded coordinates and counts are kept | public API |
| Time zones: [IANA tz database](https://www.iana.org/time-zones) | public domain |

The full license texts are published with the page: [third-party.txt](web/public/third-party.txt).

The figure, its clothes and the page design were made for this project. The code, texts and
translations were written with Claude (Anthropic), directed by the author.

## License

[MIT](LICENSE)
