# How to check this in five minutes

PixelWarden is a testnet prototype. It is not audited and nobody outside the project uses it yet.

**The claim:** you approve a contract once. When its owner swaps the code behind the same address, your next transfer
through PixelWarden is refused with `CodeChanged`, and the money stays with you.

## 1. In the browser, about two minutes, nothing to install

1. Open <https://shestakovskii.github.io/pixelwarden/>, scroll down once and press **See it live, free**, then
   **Run it live on testnet**. Your browser makes throwaway accounts and plays the whole story in about a minute.
2. Look at the three tiles: the same 5 XLM after the swap. Signed before it: kept. Signed after it: kept. Sent without
   PixelWarden: gone. **Every step and its transaction** links the transactions to stellar.expert. One step has none: a
   new payment is refused before it is sent.
3. Open **Product**, **Check a contract** and press one of the examples, or paste the address of any testnet contract.
   Three of them are real contracts of the public network, which the page only reads.
4. Open **Resources**, **Check it yourself in five minutes** and press **Do it here**: your browser asks testnet about every recorded
   transaction and the code of our contract. It takes a few seconds and sends nothing.
5. Open **Wallet**, press **Register** and **Save**, then press one of the seven tricks: the deployed contract answers. The
   first one takes about a minute. Below, **How it decides** marks the question that refused the payment, if it came that
   far. After "Swap the code" the dashboard at the top says that one contract needs you.
6. At the end of that page, **Who can still take?** opens an example: a demo shop may take 40 XLM without asking. **Close**
   takes the right back.

## 2. In a terminal, about three minutes

You need Node 22.12 or newer. No wallet, no keys, no Rust.

```sh
npm ci
npm run verify   # compares contract, code, examples and recorded transactions with the ledger, sends nothing
npm run demo     # plays the story with new accounts, stops with an error if a balance or an error code is wrong
```

A payment with one command, also for an AI agent, is under [Pay through it](README.md#pay-through-it).

## 3. Where to check each claim

| Claim | See it | Code | Test in `contracts/tripwire/src/test.rs` |
|---|---|---|---|
| A swap stops the next transfer | `npm run demo` | `guarded_transfer` | `full_story_pay_swap_refuse_reapprove` |
| It also stops a payment that was signed before the swap | `npm run demo`, step 5 | the check runs inside the transaction | none, only a real ledger can show it |
| A deposit into a vault is guarded too | `npm run demo:vault` | `guarded_call` | `a_deposit_is_credited_until_the_code_changes` |
| The payer sets limits | `npm run demo:rules` | `set_limits` | `a_payment_over_the_limit_moves_nothing`, `the_day_limit_adds_up_and_starts_again` |
| The first no refuses a payment, in a fixed order | **How it decides** on the Wallet page | `require_approved_code`, `open_limits`, `count` | none, read `guarded_transfer` from top to bottom |
| An announced update does not stop payments | `npm run demo:rules` | `approve_next` | `a_next_version_takes_over_without_a_new_approval` |
| A change made for a whole fleet at once is caught | the test only | `Address::executable()` | `a_fleet_wide_code_change_is_caught_and_a_rollback_unblocks` |
| Nobody can replace PixelWarden itself | `npm run verify` | no admin, no upgrade function | |

The contract is one file of about 540 lines: [`contracts/tripwire/src/lib.rs`](contracts/tripwire/src/lib.rs).
It has 33 tests, and those about a swap replace real Wasm: `cargo test -p tripwire` (this one needs Rust).

## What it does not do

Only transfers and calls sent through PixelWarden are protected. The same code does not mean safe code. Guarded calls
were tried with our own demo vault only. The live runs of the page use throwaway accounts; "Wallet" pays with
a practice wallet or your own, in XLM and on testnet only.
The full list is under [Limits](README.md#limits). Which test stands behind which protection: [SECURITY.md](SECURITY.md).

The code, texts and translations were written with Claude (Anthropic), directed by the author. Work on it began on
28 December 2026.
