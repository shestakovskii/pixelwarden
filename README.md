<h1 align="center">PixelWarden</h1>

<p align="center"><b>Approve a Stellar contract once. If its code changes behind the same address, PixelWarden refuses your payment.</b></p>

<p align="center">
  <a href="https://shestakovskii.github.io/pixelwarden/"><b>Open the page</b></a> ·
  <a href="https://shestakovskii.github.io/pixelwarden/wallet.html"><b>Try to trick it</b></a> ·
  <a href="JUDGES.md"><b>Check every claim in five minutes</b></a>
</p>

[![Tests](https://github.com/shestakovskii/pixelwarden/actions/workflows/tests.yml/badge.svg)](https://github.com/shestakovskii/pixelwarden/actions/workflows/tests.yml) [![Ledger check](https://github.com/shestakovskii/pixelwarden/actions/workflows/ledger.yml/badge.svg)](https://github.com/shestakovskii/pixelwarden/actions/workflows/ledger.yml)

![The page: the shop runs swapped code, so PixelWarden stops the coin and 5 XLM stay with you, under the words "They swapped the code. Your money stayed put."](docs/page.png)

## Why

You look at a contract once and then pay its address for months. On Stellar, the admin of an upgradeable contract can
replace its code on any day while the address stays the same. Nobody asks the people who pay into it.

PixelWarden is a small contract that remembers which code you approved. Every transfer or call you send through it
compares the code first, inside the same transaction. If the code is different, the payment fails and your money stays
with you, even if you signed it before the swap.

- **No admin, no upgrades.** Nobody can replace PixelWarden itself, and it never holds tokens.
- **For ordinary accounts.** The contract you pay does not have to cooperate.
- **For repeated payments** to something you do not control: a shop, an escrow, a vault.

Testnet prototype, not audited. Built for Stellar Hacks: Full Orbit, December 2026. Everything here was made after the
hackathon opened on 14 December; there is no earlier version of it.

**The same 5 XLM after the swap: kept with PixelWarden, gone without it.**

![The recorded run: the payment after the swap is refused](docs/refused.png)

## What it can do

| Feature | What it does | Try it |
|---|---|---|
| **Guarded payments** | A transfer goes through only while the contract runs the code you approved | [Run it live](https://shestakovskii.github.io/pixelwarden/#story), no wallet |
| **Guarded calls** | The same check before a call, for example a deposit into a vault | `npm run demo:vault` |
| **Your own limits** | The most in one payment and in one day, one token, an end time | [Your own rules](https://shestakovskii.github.io/pixelwarden/#rules) |
| **Announced updates** | Accept the next version in advance, so that a planned update does not stop payments | `npm run demo:rules` |
| **Check a contract** | Which code runs at an address, who seems able to replace it, what a swap changed | [Check a contract](https://shestakovskii.github.io/pixelwarden/#check-contract) |
| **Wallet** | Approve and pay any testnet contract, with a practice wallet or your own (Varial, Albedo) | [Wallet](https://shestakovskii.github.io/pixelwarden/wallet.html) |
| **Trick it yourself** | Seven ways to get at your money, and one of your own, played against the deployed contract | [Wallet](https://shestakovskii.github.io/pixelwarden/wallet.html), after registering |
| **Who can still take?** | Finds open rights to take your coins and closes them | [Wallet](https://shestakovskii.github.io/pixelwarden/wallet.html), last page |
| **Warden** | Watches contracts while the page is open and raises an alarm when code changes | The round picture in the header |
| **Terminal, AI agents, webhook** | Pay with one command, let an agent pay within a daily limit, get told about a swap | [Pay through it](#pay-through-it) |

![The dashboard of a wallet: one approved contract runs swapped code now](docs/wallet.png)

<details>
<summary><b>Everything the page can do, in detail</b></summary>

- **check any testnet contract**: which code runs there now, and whether it is the code a payer approved;
- **look at contracts of the public network**, read only: who seems able to replace the code of Blend, Soroswap or
  Reflector, and how many signatures that takes when it is an account. "Copy a link to this" gives a link that opens the
  same contract for somebody else;
- **show which contracts an account has called**: paste an address that starts with G. It lists up to eight contracts from the
  last 200 operations of the account, and says which of them can have their code replaced;
- **say what is different in swapped code**: functions that are new, gone or changed, and whether the code can still replace
  itself. It compares names and types, not what a function does. A function that the code has but does not describe is shown too;
- **register a wallet** ("Wallet"): a practice wallet made in the browser, or your own, Varial or [Albedo](https://albedo.link).
  You give it a name and the limits that every contract you approve will get. No e-mail, no password: name and limits stay
  in that browser. Then the page shows the balance, what contracts may still get today, and the contracts you approved,
  the one whose code was swapped first;
- **let you trick it yourself** ("Wallet"): seven ways to get at your money, and one of your own, each played on
  testnet against the deployed contract, with a count of what was refused, kept and lost;
- **show how it decides** ("Wallet"): the questions a payment is asked, in their order, and which one refused it;
- **pay any testnet contract through PixelWarden** ("Wallet"): approve its code, set limits, pay in XLM;
- **show who can still take your coins** ("Wallet"): rights (token allowances) that you gave earlier and that are still open,
  each with a button that closes it. PixelWarden cannot stop such a right, so it is better closed. What the search does
  not find is under [Limits](#limits);
- **compare it with your own file**: drop the `.wasm` you built or reviewed. The browser computes its
  SHA-256 and compares it with the hash on the ledger. The file is not uploaded anywhere;
- **watch contracts**: the round picture in the header sets up a warden in three steps (a name, clothes, a first
  contract). He checks every 30 seconds while the page is open and raises an alarm when the code changes. The
  profile keeps the last 35 days and the last 30 events. No e-mail, no password, no server: all of it
  stays in that browser. To take it to another one, save the profile as a picture and load it there: the data is
  inside the PNG, with a checksum against damage. The checksum does not prove who made the picture.

The passport of a contract also shows whether its code can be replaced at all, who seems to be able to ask for it (a hint
from the names in its storage, not a proof), and earlier changes of code as far as the server remembers them (about a
week).

![A payment over the payer's own limit: the page marks the sixth question, the one that refused it](docs/decides.png)

![The profile, filled with example data: two watched contracts, one with changed code](docs/profile.png)

</details>

## How to run

It takes about five minutes. You need Node 22.12 or newer. No wallet, no keys, no Rust.

```sh
npm ci
npm run verify   # compares the records below with the ledger, sends nothing
npm run demo     # plays the whole story
```

The demo creates throwaway testnet accounts and takes about a minute. Every transaction is
printed with a link. You should see:

1. A payer approves a shop contract and pays it 5 XLM. The payment arrives.
2. The shop's admin swaps the code.
3. A payment that was signed before the swap reaches the ledger and **fails** with `CodeChanged`.
   A new payment is refused before it is sent. The shop's balance does not change.
4. The same 5 XLM sent without PixelWarden go through to the swapped code.
5. The payer approves the new code, and payments work again.

The script checks balances and the exact error code, and stops with an error if anything differs.

<details>
<summary><b>Two more demos: a vault, and your own rules</b></summary>

Some contracts, such as vaults, credit only money that comes through their own function. The second
script makes a guarded deposit into a demo vault, swaps the vault's code and shows that the next
deposit is refused:

```sh
npm run demo:vault
```

The third one shows the payer's own rules: a limit for one payment and one for a day, and the next
version of the code accepted before it is there, so that an announced update does not stop payments:

```sh
npm run demo:rules
```

The first story also runs in the browser:

```sh
npm run web    # then open the address it prints
```

</details>

## On testnet

| Record | On the ledger |
|---|---|
| PixelWarden contract | [`CCDPEH6QY4F3NEM35HIGY6YRLNBKUMAH4AYQ6WOAWPQPPBNRXPI4HIZE`](https://stellar.expert/explorer/testnet/contract/CCDPEH6QY4F3NEM35HIGY6YRLNBKUMAH4AYQ6WOAWPQPPBNRXPI4HIZE) |
| Its code (SHA-256 of `wasm/tripwire.wasm`) | `33d955ccbb752bae29bb41ecd44f816070ee37badf6e22016851e2cd1c9d4e4d` |
| Payment accepted | [`00482282…`](https://stellar.expert/explorer/testnet/tx/00482282d41348d3d1bb5aeae94f5b27f89038d7e1b53779e1d2de8e0e2faeec) |
| Code swapped | [`a13b917d…`](https://stellar.expert/explorer/testnet/tx/a13b917dd2764783684a2ad7b8b7156a9c36fefbbc7c0a9eac7fd63efef417f1) |
| Payment signed before the swap, refused | [`c7a08470…`](https://stellar.expert/explorer/testnet/tx/c7a0847068a30055452a24d9e1b785e0bda3567341ca16b5ff28360964e96fce) |
| The same payment without PixelWarden goes through | [`daa50440…`](https://stellar.expert/explorer/testnet/tx/daa504401da95fcd8a0efb610ef9e53b1663bb15deb2378a9f55479349bed5fa) |
| Limits set by the payer | [`96323a38…`](https://stellar.expert/explorer/testnet/tx/96323a387da7371edf6f3175293f8d7038fd08cef24d262f70c2e2bcda833d76) |
| Deposit into a vault accepted and credited | [`37058488…`](https://stellar.expert/explorer/testnet/tx/37058488017dfd14795de9a6223a13a88bf707ee677f70bf35375322057cd06d) |
| Next version accepted in advance | [`9e215589…`](https://stellar.expert/explorer/testnet/tx/9e2155892474824af83f8b0af62132dee018860a0de1305d6a0b8144101fbaba) |
| Payment after the announced change arrives | [`fcc113ee…`](https://stellar.expert/explorer/testnet/tx/fcc113ee53093a8b02f02d9340adbd9903ca3c4003e4c9e4b30737285499e9bc) |

`npm run verify` asks the ledger about this table, without keys and without an account. It ends with an
error if the contract, its code or one of the recorded transactions is not what is said here.
GitHub is set to run it every day, and the tests at every push: the two badges at the top show the last result.
Without a terminal: on the page, under "Check it yourself in five minutes", "Do it here" compares the recorded transactions and the code.

## How it works

The contract is one file of about 540 lines with 33 tests. It has no admin, no upgrade function, and never holds tokens.

The current hash comes from `Address::executable()` (CAP-68), so the network answers, not a server. If
a contract takes its code from another contract by reference (CAP-85), the resolved hash is compared,
so a change made for a whole fleet at once is caught too. There is a test for this.

In the code the contract is called `tripwire`.

<details>
<summary><b>The functions of the contract</b></summary>

| Function | What it does |
|---|---|
| `approve(owner, target, reviewed_hash)` | Stores the code hash the payer reviewed. Refuses if the contract runs anything else at that moment. |
| `guarded_transfer(owner, token, target, amount)` | Compares the contract's current code with the approved one and checks the limits. Only then the tokens move, straight from the payer to the contract. |
| `guarded_call(owner, target, function, args)` | The same checks, then calls a function of the contract, for example `deposit` of a vault. The payer's signature covers exactly this call and the transfers inside it. If the contract fails, the error is `TargetFailed`, so it cannot look like `CodeChanged`. |
| `check(owner, target)` | Returns the approved hash, the current hash and a verdict. Free to call. |
| `set_limits(owner, target, limits)` | Sets or removes the payer's own limits for a contract: one token, the most in one payment, the most in one day, an end time. Works before the approval too. |
| `approve_next(owner, target, next_hash, not_before)` | Accepts the next version before the target runs it. The first payment that meets it from that time on makes it the approved one. |
| `withdraw_next(owner, target)` | Takes the next version back. |
| `terms(owner, target)` | Returns the limits, what counts against today's limit, and the next version. Free to call. |
| `revoke(owner, target)` | Forgets the approval, its limits and the next version. |

</details>

### What its errors mean

<details>
<summary><b>All 14 errors, and what to do</b></summary>

A payment is asked these questions in this order, and the first no refuses it: is the amount above zero (5), is the
contract approved (1), does it run the approved code or an accepted next version (2, 11), and, if you set limits, is their
end time still ahead (7), is it the right token (10), is it within the limit of one payment (8) and of the day (9). The
other errors come from approving, setting limits and guarded calls.

| | Error | What it means | What to do |
|---|---|---|---|
| 1 | `NotApproved` | You have not approved the code of this contract. | Look at its code first. If you trust it, approve it. |
| 2 | `CodeChanged` | The code behind the address is not the one you approved. | Do not pay it. Ask the owner what was changed. Approve the new code only if you trust it. |
| 3 | `NotWasmContract` | There is no contract code at this address, so there is nothing to approve. | Check the address. You cannot pay an ordinary account or a built-in coin through PixelWarden. |
| 4 | `UnexpectedCode` | The code running now is not the code you looked at. | Look at the contract again. Approve what runs there now only if you trust it. |
| 5 | `InvalidAmount` | The amount has to be above zero. | Enter an amount above zero. |
| 6 | `TargetFailed` | The contract itself refused the call. | Ask the contract's owner. The code matched your approval, so something else failed. |
| 7 | `Expired` | The end time in your limits has passed. | To keep paying, set limits with a later end time, or remove them. |
| 8 | `OverPaymentLimit` | It is more than you allow in one payment. | Pay less. If the amount is right, raise your limit. |
| 9 | `OverDayLimit` | It would be more than you allow in one day. | Wait: the day ends 24 hours after its first payment. If the amount is right, raise your limit. |
| 10 | `OtherToken` | Your limits are set for a different coin. | Pay in the coin of your limits, or change your limits. |
| 11 | `NextTooEarly` | The version you accepted in advance is not active yet. | Wait until the time you set. If you trust the new code, you can approve it now. |
| 12 | `InvalidLimits` | A limit is zero or less, or its end time has passed. | Enter limits above zero and an end time in the future. |
| 13 | `NoNext` | No next version was accepted in advance. | Nothing to do: there is no version to take back. |
| 14 | `AllowanceGrew` | The call tried to let the contract take more later. | Do not repeat it. The contract wanted the right to take more later: ask its owner why. |

</details>

### Pay through it

In the browser: open "Wallet", register a wallet, and paste the address under "Pay a contract". In a terminal,
with [Stellar CLI](https://developers.stellar.org/docs/tools/cli) 30, it takes a test account and two calls. The page shows the code a
contract runs under "Check a contract".

```sh
stellar keys generate me --network testnet --fund
stellar contract id asset --asset native --network testnet   # the address of the token, here XLM

# once: this is the code I looked at
stellar contract invoke --id CCDPEH6QY4F3NEM35HIGY6YRLNBKUMAH4AYQ6WOAWPQPPBNRXPI4HIZE --source me --network testnet \
  -- approve --owner me --target <contract you pay> --reviewed_hash <code it runs>

# every time: 5 XLM, refused with error 2, CodeChanged, if the code is another one
stellar contract invoke --id CCDPEH6QY4F3NEM35HIGY6YRLNBKUMAH4AYQ6WOAWPQPPBNRXPI4HIZE --source me --network testnet \
  -- guarded_transfer --owner me --token <address of the token> --target <contract you pay> --amount 50000000
```

The same with one command. It makes a test wallet the first time (its key goes into `.env`, which Git ignores), shows
the code, who can probably replace it, and pays only if you have approved exactly that code:

```sh
npm run pay -- <contract you pay> 5                      # refused at first, and says which hash to approve
npm run pay -- <contract you pay> 5 --approve <hash>     # approves this code, then pays 5 XLM
npm run pay -- <contract you pay> --per-payment 5 --per-day 20
```

"Check a contract" on the page has a button that copies the command which approves the code it shows.

<details>
<summary><b>Let an AI agent pay</b></summary>

`npm run agent` is an [MCP](https://modelcontextprotocol.io) server on standard input and output, with three tools: `look`,
`check` and `pay`. It uses the test wallet of `npm run pay`. No tool approves code or sets limits: a person does that, and
an agent pays only a contract with a daily limit. Every answer is searched for the key before it leaves.

```json
{ "mcpServers": { "pixelwarden": { "command": "node", "args": ["<this folder>/scripts/agent.js"] } } }
```

What this does not stop: an agent that may also read files or run commands on the same computer can read the key in `.env`
and do with it whatever you can. Give it only these three tools, or run the server under another user.

</details>

<details>
<summary><b>Get told about a swap</b></summary>

```sh
npm run watch -- <contract id> --webhook https://your-webhook
```

The watcher asks for the hash every 10 seconds, prints a line when it changes and posts JSON to the
webhook. If the webhook fails, it tries again on the next round. It remembers hashes only while it runs.

</details>

## Limits

Which attack is stopped by what, and where the keys are: [SECURITY.md](SECURITY.md). What is not protected:

- Only transfers and calls sent through PixelWarden are protected. A direct one is not checked.
- "Wallet" pays in XLM and on testnet only. The key of a practice wallet lies unprotected in the storage of that
  browser. Our tests of Varial and Albedo use stand-ins for them.
- The same hash does not mean the code is safe, and says nothing about the contract's stored data. An
  admin can still change settings that the approved code allows.
- Nobody outside this project uses it yet.

<details>
<summary><b>All other limits</b></summary>

- Guarded calls work in the contract, in `npm run demo:vault` and in the live run "Your own rules" of the page. The page plays
  both runs with throwaway accounts. "Wallet" pays with your wallet, but has no guarded calls.
- A day of a limit begins with its first payment and ends 24 hours later. Two payments around its end can
  together be more than the limit.
- With limits, a guarded call is measured by the payer's balance of the named token, and may not raise the
  target's allowance of it. Other tokens moved by the same call are not counted.
- A payment signed before an accepted next version took over fails and has to be signed again.
- A guarded call was tried with our own demo vault only, not with a real vault or lending pool.
- Contracts that the target itself calls, such as the pool behind a vault, are not checked.
- A token allowance that you gave the target earlier needs no new signature, so a target can spend it
  whatever PixelWarden says. "Who can still take?" on the Wallet page finds and closes such rights, with these gaps: it
  searches about the last week of the whole ledger and the last 200 operations of the account, so older rights are
  missing. Only coins built into the network are listed, and it looks at 20 rights at most. Coins with code of their own
  are counted, because closing one would mean signing for code that nobody has checked. The page says how many it left out.
- The list of the contracts you approved comes from the same search and from what the browser remembers of the Wallet
  page, so an older approval may be missing. It looks at 24 contracts, shows eight and counts the others.
- Anyone can make PixelWarden call a target they approved. Never send tokens to PixelWarden itself or
  give it rights in another contract.
- The hash is read during your transfer. If the target itself is higher up in the same call, it can
  still change its code after the check. Start guarded transfers from your own account.
- The token contract is not checked. PixelWarden looks only at the receiver.
- The page shows whether GitHub has a build attestation for the code (SEP-55), but does not verify its
  signature.
- An approval is kept for about 120 days after it was last used. After that the network archives it,
  and the next transaction has to restore it.

About the page:

- The figure on the page, the warden, has a wardrobe. There are 52 things in it; 18 of them are won by using the
  page, for example by checking contracts, and so are 4 of the 8 backgrounds. Nothing is sold, and the
  contract knows nothing of it.
- The transfers that fly over the globe are drawings, not payments. The page says so next to the map.
- A warden's card that comes in a link is not checked by anyone. Its maker decides what it says.
- Watched contracts are checked only while the page is open, and are remembered only in that browser.
- The map is a snapshot of the public network from the date shown under it. This prototype itself runs
  on testnet. Your region is guessed from the browser's time zone, which stays in the browser.
- The page has six languages. The translations were made by AI, and native speakers have not checked them.

</details>

### Before real money

- An audit by somebody from outside.
- Payments on the public network. So far you can only look there: payments run on testnet.
- Trials with vaults and shops that are not our own.

## Similar work

<details>
<summary><b>Other projects that care about the code behind an address</b></summary>

Others, most of them built in the same weeks, also care about the code behind an address:

- **Inside a smart account or for one purpose:** [Ancla](https://github.com/Psybre/Ancla) pins code inside a smart
  account, [Postern](https://github.com/ROHANROOSWELT/Postern) for withdrawals from lending pools, and
  [Countersign](https://github.com/mdlog/countersign) lets a contract refuse its own unverified upgrades.
- **Libraries for the contract that pays:** [PinLock](https://github.com/aditi3175/PinLock) and
  [Fuenzer Lock](https://github.com/Yogs4R/fuenzer-lock).
- **One signed call tied to the code it was signed for:** [Void If Altered](https://github.com/Driedsandwich/void-if-altered),
  [CODEPIN](https://github.com/karagozemin/CODEPIN), [Lever](https://github.com/leverwatch/lever) and
  [Linchpin](https://github.com/promise-paula/linchpin).
- **Rights to take coins:** [Lapse](https://github.com/big14way/lapse) lists open allowances too, and closes several with one
  signature. It gave the idea for "Who can still take?".

PixelWarden keeps a standing approval for someone with an ordinary account: approve the code once, and every
later payment is compared with it until you approve another. No code was taken from these projects.

</details>

## Develop

```sh
npm test                                   # watcher, passport and network helpers
npm run lint                               # ESLint, no findings allowed
cargo test -p tripwire                     # contract, against real Wasm swaps
stellar contract build --out-dir wasm      # needs Rust, wasm32v1-none and Stellar CLI 30
npm run deploy                             # puts a new contract on testnet, updates deployments.json
```

| Path | |
|---|---|
| `contracts/tripwire` | The contract and its tests |
| `contracts/demo-vault` | The demo vault, which credits only its own `deposit` |
| `contracts/demo-vault-next` | Its next version: the same credits, and depositors can take their money back |
| `contracts/demo-till`, `contracts/demo-till-swapped` | The demo shop before and after the swap |
| `src` | Story, passport, watcher and network code shared by the scripts and the page |
| `testing` | A testnet without a network, for the tests |
| `scripts` | The demos, `pay`, the server for agents, the watcher, `verify` and the deployment |
| `web` | The page. Static, no server |
| `tools` | Makes the clothes of the figure, the flowers behind the page, the garden under it and the map data. Not needed to run anything |
| `wasm` | Built contracts, so that the demo needs no Rust |

## Credits

<details>
<summary><b>Libraries, fonts and data of others, with their licenses</b></summary>

| What | License |
|---|---|
| [soroban-sdk](https://github.com/stellar/rs-soroban-sdk), [stellar-sdk](https://github.com/stellar/js-stellar-sdk) | Apache-2.0 |
| [Varial SDK](https://www.npmjs.com/package/@stellar/varial-sdk), talks to the visitor's own wallet | Apache-2.0 |
| [Albedo intent](https://www.npmjs.com/package/@albedo-link/intent), the same for Albedo | MIT |
| [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk), [Zod](https://github.com/colinhacks/zod), for `npm run agent` | MIT |
| [three.js](https://github.com/mrdoob/three.js), draws the figure | MIT |
| [Paper Shaders](https://github.com/paper-design/shaders), the liquid metal on the buttons | Apache-2.0 |
| [flag-icons](https://github.com/lipis/flag-icons) | MIT |
| [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator), the squares of the QR code on a card | MIT |
| [Pixelify Sans](https://github.com/eifetx/Pixelify-Sans), the pixel font | OFL-1.1 |
| [Archivo](https://github.com/Omnibus-Type/Archivo), the text font | OFL-1.1 |
| [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono), the font of code, addresses and numbers | OFL-1.1 |
| [Vite](https://github.com/vitejs/vite) | MIT |
| Land shapes: [Natural Earth](https://www.naturalearthdata.com) through [world-atlas](https://github.com/topojson/world-atlas) | public domain, ISC |
| Places of nodes: [Radar](https://radar.withobsrvr.com) by OBSRVR. Only rounded coordinates and counts are kept | public API |
| Time zones: [IANA tz database](https://www.iana.org/time-zones) | public domain |

The full license texts are published with the page: [third-party.txt](web/public/third-party.txt).

The figure, its clothes and the page design were made for this project. The code, texts and
translations were written with Claude (Anthropic), directed by the author.

</details>

The code, texts and translations were written with Claude (Anthropic), directed by the author.

## License

[MIT](LICENSE)
