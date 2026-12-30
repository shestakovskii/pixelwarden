# Security

PixelWarden is a testnet prototype. Nobody from outside has audited it. Do not use it for real money.

Found a hole? Open an [issue](https://github.com/shestakovskii/pixelwarden/issues). There is only play money here, so it
may be public. Never put a secret key in it.

## What is protected, and which test shows it

The contract. Tests are in [`contracts/tripwire/src/test.rs`](contracts/tripwire/src/test.rs), and those about a swap replace real Wasm.

| Attack | What stops it | Test |
|---|---|---|
| The owner swaps the code behind the address | The code is compared in the same transaction as the payment | `full_story_pay_swap_refuse_reapprove` |
| The code of a whole fleet is changed at one place | The resolved hash is compared | `a_fleet_wide_code_change_is_caught_and_a_rollback_unblocks` |
| The code is swapped between the look and the approval | `approve` names the hash that was looked at | `approving_code_that_is_not_running_is_refused` |
| Somebody else approves, or changes limits | The payer has to sign | `every_change_needs_the_owner_signature`, `limits_and_next_versions_need_the_owner_signature` |
| A signature is used for another payment | It covers exactly this call | `owner_signature_covers_exactly_this_transfer`, `owner_signature_covers_exactly_this_deposit` |
| The day limit is started anew by setting it again | What was spent stays counted | `a_day_limit_cannot_be_escaped_by_setting_it_again` |
| A guarded call leaves a right to take more later | With limits, the allowance may not grow | `with_limits_a_call_cannot_leave_an_allowance_behind` |

The page, `npm run pay` and `npm run agent`. Tests are in [`test`](test).

| Attack | What stops it | Test |
|---|---|---|
| A wallet gives back another transaction than it was asked to sign | Its hash is compared before it is sent | `trial.test.js`: "what a wallet gives back is sent only if it is the same transaction, signed" |
| An answer is lost, and the payment is made twice | The ledger is asked first | `own-wallet.test.js`: "an answer that got lost says nothing: the ledger is asked before anybody pays twice" |
| An AI agent approves swapped code by itself | It has no tool for that | `agent.test.js`: "an agent can look, check and pay, and nothing else" |
| An AI agent spends without end | It pays only approved code with a daily limit | `agent.test.js`: "pay: only approved code, only within a daily limit" |
| The key gets into an answer to an agent | Every answer is searched for it, in its usual forms | `agent.test.js`: "no answer holds the key, whoever repeats it" |
| A coin with code of its own asks for a signature under the name of closing a right | Only coins built into the network can be closed | `found.test.js`: "a coin with code of its own gets no signature" |
| A stranger's site shows "Wallet" inside itself and leads presses to it | The page works only in a window of its own | none, tried by hand |

Names that a contract gives itself are written by strangers. The page shows them as text. An agent gets addresses
only, except for the name of the coin in the limits you set, cut to 12 characters.

## Where the keys are

- **Practice wallet of the page:** in the storage of that browser, unprotected. Whoever can use the browser can take it.
  "Forget this wallet" removes it.
- **`npm run pay` and `npm run agent`:** in `.env`, which Git ignores. An agent that may also read files can read it.
- **Your own wallet (Varial, Albedo):** the key stays there. The page only gets signed transactions.
- **GitHub:** the workflows use no secrets of ours. They may only read the code; one job may publish the page. Foreign actions are pinned to a commit.

## Packages of others

GitHub is set to run `npm audit` and `cargo audit` every week and whenever a lock file changes. `npm audit` fails from the
level "high" on.

One known finding is left out on purpose, in [`.cargo/audit.toml`](.cargo/audit.toml): RUSTSEC-2026-0387 in `crypto-bigint`.
Only the tests of the contract use that package. The contract on the ledger does not contain it.

What PixelWarden does not protect from is listed under [Limits](README.md#limits).
