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

Some contracts, such as vaults, credit only money that comes through their own function. The second
script makes a guarded deposit into a demo vault, swaps the vault's code and shows that the next
deposit is refused:

```sh
npm run demo:vault
```

The first story also runs in the browser:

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
  stays in that browser. You can save the profile to a file and load it in another browser.

The warden has a wardrobe. There are 42 things in it; 14 of them are won by using the
page, for example by checking contracts. Nothing is sold.

![The profile, filled with example data: two watched contracts, one with changed code](docs/profile.png)

## On testnet

| | |
|---|---|
| PixelWarden contract | [`CCEESXFFYG3J3T44JGITAKMQ34E6MG26TMETP5CLXVGOQYD4K2TUVMRE`](https://stellar.expert/explorer/testnet/contract/CCEESXFFYG3J3T44JGITAKMQ34E6MG26TMETP5CLXVGOQYD4K2TUVMRE) |
| Its code (SHA-256 of `wasm/tripwire.wasm`) | `f85e0ef5142604859039957718af3d775e5a8dd6091e55f77ab3e5d335e28fbc` |
| Payment accepted | [`cfc3a811…`](https://stellar.expert/explorer/testnet/tx/cfc3a8117cee564e9b9fc8070bf6562ab1189aacc4092e0b7638eba7225d0afd) |
| Code swapped | [`eb4c171a…`](https://stellar.expert/explorer/testnet/tx/eb4c171a793be5b72ed4745aa60a391dc42b1e745bef0ca2dcef984e5ae5757b) |
| Payment refused | [`324e6046…`](https://stellar.expert/explorer/testnet/tx/324e604655a2c5cabc5294497697f651325926c287f26ecb89ea984eb337dffe) |
| Deposit into a vault accepted and credited | [`9dba6253…`](https://stellar.expert/explorer/testnet/tx/9dba625351c81f168c6e0f97a6d61821adda7b5f423473b0a2e6e8400b787a50) |
| Vault's code swapped | [`5d18a5e4…`](https://stellar.expert/explorer/testnet/tx/5d18a5e4a7bea7a0a484943eb46e3adfa3d1ae480d7494d20404739359ff29c2) |
| Deposit refused | [`6598c822…`](https://stellar.expert/explorer/testnet/tx/6598c822373ccd35dd2938b4c7c190a847fe071911fdea966f3055da8d8829f7) |

## How it works

| Function | What it does |
|---|---|
| `approve(owner, target, reviewed_hash)` | Stores the code hash the owner reviewed. Fails if the target runs anything else at that moment. |
| `guarded_transfer(owner, token, target, amount)` | Reads the target's current hash. Moves the tokens straight from owner to target only if it matches. |
| `guarded_call(owner, target, function, args)` | The same check, then calls a function of the target, for example `deposit` of a vault. The owner's signature covers exactly this call and the transfers inside it. If the target fails, the error is `TargetFailed`, so it cannot look like `CodeChanged`. |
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

- Only transfers and calls sent through PixelWarden are protected. A direct one is not checked.
- Guarded calls work in the contract and in `npm run demo:vault`. The page does not offer them yet.
- A guarded call was tried with our own demo vault only, not with a real vault or lending pool.
- Contracts that the target itself calls, such as the pool behind a vault, are not checked.
- A token allowance that you gave the target earlier needs no new signature, so a target can spend it
  whatever PixelWarden says.
- Anyone can make PixelWarden call a target they approved. Never send tokens to PixelWarden itself or
  give it rights in another contract.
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

- The transfers that fly over the globe are drawings, not payments. The page says so next to the map.
- A warden's card that comes in a link is not checked by anyone. Its maker decides what it says.
- Watched contracts are checked only while the page is open, and are remembered only in that browser.
- The map is a snapshot of the public network from the date shown under it. This prototype itself runs
  on testnet. Your dot is guessed from the browser's time zone.
- The page has seven languages. The translations were made by AI, and native speakers have not checked them.

## Similar work

[Ancla](https://github.com/Psybre/Ancla) pins code inside a smart account,
[Postern](https://github.com/ROHANROOSWELT/Postern) pins it for withdrawals from lending pools, and
[Countersign](https://github.com/mdlog/countersign) lets a contract refuse its own unverified upgrades.
Others built in the same weeks also compare the code inside the transaction.
[PinLock](https://github.com/aditi3175/PinLock) and [Fuenzer Lock](https://github.com/Yogs4R/fuenzer-lock)
are libraries for the contract that pays. [Void If Altered](https://github.com/Driedsandwich/void-if-altered),
[CODEPIN](https://github.com/karagozemin/CODEPIN), [Lever](https://github.com/leverwatch/lever) and
[Linchpin](https://github.com/promise-paula/linchpin) tie a signed call to the code it was signed for.
PixelWarden keeps a standing approval for someone with an ordinary account: approve the code once, and every
later payment is compared with it until you approve another. No code was taken from these projects.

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
| `contracts/demo-vault` | The demo vault, which credits only its own `deposit` |
| `contracts/demo-till`, `contracts/demo-till-swapped` | The demo shop before and after the swap |
| `src` | Story, passport, watcher and network code shared by the scripts and the page |
| `web` | The page. Static, no server |
| `tools` | Makes the clothes of the figure, the flowers behind the page, the garden under it and the map data. Not needed to run anything |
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
