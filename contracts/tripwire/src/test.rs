//! Targets are the real Wasm files from `wasm/`, so a swap here is a real swap.
extern crate std;

use super::*;
use soroban_sdk::{
    testutils::{
        storage::Persistent as _, Address as _, Events as _, Ledger as _, MockAuth, MockAuthInvoke,
    },
    token::StellarAssetClient,
    vec, ContractExecutable, ContractExecutableRef, Event as _, IntoVal, String,
};

mod till {
    soroban_sdk::contractimport!(file = "../../wasm/demo_till.wasm");
}
mod vault {
    soroban_sdk::contractimport!(file = "../../wasm/demo_vault.wasm");
}
mod swapped {
    soroban_sdk::contractimport!(file = "../../wasm/demo_till_swapped.wasm");
}

struct Setup {
    env: Env,
    tripwire: TripwireClient<'static>,
    token: TokenClient<'static>,
    owner: Address,
    target: Address,
    hash: BytesN<32>,
}

fn setup() -> Setup {
    let env = Env::default();
    env.mock_all_auths();
    let owner = Address::generate(&env);
    let admin = Address::generate(&env);
    let asset = env.register_stellar_asset_contract_v2(admin.clone());
    StellarAssetClient::new(&env, &asset.address()).mint(&owner, &1_000);
    let target = env.register(till::WASM, (admin,));
    Setup {
        tripwire: TripwireClient::new(&env, &env.register(Tripwire, ())),
        token: TokenClient::new(&env, &asset.address()),
        hash: env.deployer().upload_contract_wasm(till::WASM),
        owner,
        target,
        env,
    }
}

impl Setup {
    fn approve(&self) {
        self.tripwire.approve(&self.owner, &self.target, &self.hash);
    }

    fn swap_code(&self) -> BytesN<32> {
        let new_hash = self.env.deployer().upload_contract_wasm(swapped::WASM);
        till::Client::new(&self.env, &self.target).upgrade(&new_hash);
        new_hash
    }

    fn try_pay(&self, amount: i128) -> Result<(), Error> {
        match self.tripwire.try_guarded_transfer(
            &self.owner,
            &self.token.address,
            &self.target,
            &amount,
        ) {
            Ok(_) => Ok(()),
            Err(e) => Err(e.expect("a Tripwire error, not a host error")),
        }
    }

    fn status(&self) -> Status {
        self.tripwire.check(&self.owner, &self.target).status
    }

    fn balances(&self) -> (i128, i128) {
        (
            self.token.balance(&self.owner),
            self.token.balance(&self.target),
        )
    }
}

#[test]
fn full_story_pay_swap_refuse_reapprove() {
    let s = setup();
    s.approve();
    assert_eq!(s.try_pay(100), Ok(()));
    assert_eq!(s.balances(), (900, 100));

    let new_hash = s.swap_code();
    assert_eq!(s.try_pay(100), Err(Error::CodeChanged));
    assert_eq!(s.balances(), (900, 100));

    s.tripwire.approve(&s.owner, &s.target, &new_hash);
    assert_eq!(s.try_pay(100), Ok(()));
    assert_eq!(s.balances(), (800, 200));
}

#[test]
fn check_reports_each_state() {
    let s = setup();
    let report = s.tripwire.check(&s.owner, &s.target);
    assert_eq!(report.status, Status::NotApproved);
    assert_eq!(report.approved, None);
    assert_eq!(report.current, Some(s.hash.clone()));

    s.approve();
    assert_eq!(s.status(), Status::Unchanged);

    let new_hash = s.swap_code();
    let report = s.tripwire.check(&s.owner, &s.target);
    assert_eq!(report.status, Status::Changed);
    assert_eq!(report.approved, Some(s.hash.clone()));
    assert_eq!(report.current, Some(new_hash));
}

#[test]
fn transfer_without_approval_is_refused() {
    let s = setup();
    assert_eq!(s.try_pay(100), Err(Error::NotApproved));
    assert_eq!(s.balances(), (1_000, 0));
}

#[test]
fn revoked_approval_blocks_transfers() {
    let s = setup();
    s.approve();
    s.tripwire.revoke(&s.owner, &s.target);
    assert_eq!(s.try_pay(100), Err(Error::NotApproved));
    assert_eq!(
        s.tripwire.try_revoke(&s.owner, &s.target),
        Err(Ok(Error::NotApproved))
    );
}

#[test]
fn approval_belongs_to_one_owner() {
    let s = setup();
    s.approve();
    let other = Address::generate(&s.env);
    assert_eq!(
        s.tripwire.check(&other, &s.target).status,
        Status::NotApproved
    );
}

#[test]
fn approving_code_that_is_not_running_is_refused() {
    let s = setup();
    s.swap_code();
    assert_eq!(
        s.tripwire.try_approve(&s.owner, &s.target, &s.hash),
        Err(Ok(Error::UnexpectedCode))
    );
}

#[test]
fn only_wasm_contracts_can_be_approved() {
    let s = setup();
    for target in [s.token.address.clone(), Address::generate(&s.env)] {
        assert_eq!(
            s.tripwire.try_approve(&s.owner, &target, &s.hash),
            Err(Ok(Error::NotWasmContract))
        );
    }
}

#[test]
fn zero_and_negative_amounts_are_refused() {
    let s = setup();
    s.approve();
    assert_eq!(s.try_pay(0), Err(Error::InvalidAmount));
    assert_eq!(s.try_pay(-1), Err(Error::InvalidAmount));
}

#[test]
fn a_failed_token_transfer_moves_nothing() {
    let s = setup();
    s.approve();
    assert!(s
        .tripwire
        .try_guarded_transfer(&s.owner, &s.token.address, &s.target, &1_001)
        .is_err());
    assert_eq!(s.balances(), (1_000, 0));
}

#[test]
fn every_change_needs_the_owner_signature() {
    let s = setup();
    s.approve();
    s.env.set_auths(&[]);
    assert!(s
        .tripwire
        .try_approve(&s.owner, &s.target, &s.hash)
        .is_err());
    assert!(s.tripwire.try_revoke(&s.owner, &s.target).is_err());
    assert!(s
        .tripwire
        .try_guarded_transfer(&s.owner, &s.token.address, &s.target, &1)
        .is_err());
    // Reading needs no signature.
    assert_eq!(s.status(), Status::Unchanged);
}

#[test]
fn owner_signature_covers_exactly_this_transfer() {
    let s = setup();
    s.approve();
    let args = (&s.owner, &s.token.address, &s.target, 100_i128).into_val(&s.env);
    s.env.mock_auths(&[MockAuth {
        address: &s.owner,
        invoke: &MockAuthInvoke {
            contract: &s.tripwire.address,
            fn_name: "guarded_transfer",
            args,
            sub_invokes: &[MockAuthInvoke {
                contract: &s.token.address,
                fn_name: "transfer",
                args: (&s.owner, &s.target, 100_i128).into_val(&s.env),
                sub_invokes: &[],
            }],
        },
    }]);
    assert!(s
        .tripwire
        .try_guarded_transfer(&s.owner, &s.token.address, &s.target, &101)
        .is_err());
    assert_eq!(s.try_pay(100), Ok(()));
}

#[test]
fn approve_and_revoke_publish_events() {
    let s = setup();
    let (owner, target) = (s.owner.clone(), s.target.clone());
    s.approve();
    let approved = Approved {
        owner: owner.clone(),
        target: target.clone(),
        wasm_hash: s.hash.clone(),
    };
    assert_eq!(
        s.env.events().all(),
        std::vec![approved.to_xdr(&s.env, &s.tripwire.address)]
    );
    s.tripwire.revoke(&owner, &target);
    assert_eq!(
        s.env.events().all(),
        std::vec![Revoked { owner, target }.to_xdr(&s.env, &s.tripwire.address)]
    );
}

#[test]
fn approving_and_paying_keep_the_approval_alive() {
    let s = setup();
    let key = DataKey::Approval(s.owner.clone(), s.target.clone());
    let days_left = || {
        s.env.as_contract(&s.tripwire.address, || {
            s.env.storage().persistent().get_ttl(&key) / DAY
        })
    };
    s.approve();
    assert_eq!(days_left(), 120);
    s.env.ledger().with_mut(|l| l.sequence_number += 2 * DAY);
    assert_eq!(days_left(), 118);
    s.tripwire
        .guarded_transfer(&s.owner, &s.token.address, &s.target, &1);
    assert_eq!(days_left(), 120);
}

/// CAP-85: one owner can repoint many contracts at new code in one step,
/// without touching the contracts themselves.
#[contract]
struct Fleet;

#[contractimpl]
impl Fleet {
    pub fn publish(env: Env, tag: String, hash: BytesN<32>) {
        env.executable_refs().set(&tag, &hash);
    }

    pub fn launch(env: Env, tag: String, admin: Address) -> Address {
        env.deployer()
            .with_current_contract([0u8; 32])
            .deploy_contract(
                ContractExecutable::ExternalRef(ContractExecutableRef {
                    owner: env.current_contract_address(),
                    tag,
                }),
                (admin,),
            )
    }
}

#[test]
fn a_fleet_wide_code_change_is_caught_and_a_rollback_unblocks() {
    let mut s = setup();
    let fleet = FleetClient::new(&s.env, &s.env.register(Fleet, ()));
    let tag = String::from_str(&s.env, "till");
    fleet.publish(&tag, &s.hash);
    s.target = fleet.launch(&tag, &s.owner);
    s.approve();
    assert_eq!(s.try_pay(100), Ok(()));

    fleet.publish(&tag, &s.env.deployer().upload_contract_wasm(swapped::WASM));
    assert_eq!(s.try_pay(100), Err(Error::CodeChanged));
    assert_eq!(s.balances(), (900, 100));

    fleet.publish(&tag, &s.hash);
    assert_eq!(s.try_pay(100), Ok(()));
}

/// The same setup, but the target is a vault that takes money only through `deposit`.
fn vault_setup() -> (Setup, vault::Client<'static>) {
    let mut s = setup();
    let admin = Address::generate(&s.env);
    s.target = s
        .env
        .register(vault::WASM, (admin, s.token.address.clone()));
    s.hash = s.env.deployer().upload_contract_wasm(vault::WASM);
    let client = vault::Client::new(&s.env, &s.target);
    (s, client)
}

impl Setup {
    /// `deposit(from, amount)` of the target through Tripwire.
    fn deposit_args(&self, amount: i128) -> Vec<Val> {
        (&self.owner, amount).into_val(&self.env)
    }

    fn try_deposit(&self, amount: i128) -> Result<i128, Error> {
        match self.tripwire.try_guarded_call(
            &self.owner,
            &self.target,
            &Symbol::new(&self.env, "deposit"),
            &self.deposit_args(amount),
        ) {
            Ok(answer) => Ok(answer.unwrap().into_val(&self.env)),
            Err(e) => Err(e.expect("a Tripwire error, not a host error")),
        }
    }
}

#[test]
fn a_deposit_is_credited_until_the_code_changes() {
    let (s, vault) = vault_setup();
    assert_eq!(s.try_deposit(100), Err(Error::NotApproved));
    s.approve();
    assert_eq!(s.try_deposit(100), Ok(100));
    assert_eq!(s.try_deposit(50), Ok(150));
    assert_eq!(vault.credit(&s.owner), 150);
    assert_eq!(s.balances(), (850, 150));

    vault.upgrade(&s.env.deployer().upload_contract_wasm(swapped::WASM));
    assert_eq!(s.try_deposit(100), Err(Error::CodeChanged));
    assert_eq!(s.balances(), (850, 150));
}

/// The owner's signature for a deposit of `signed` with a transfer of `moved` inside.
fn sign_deposit(s: &Setup, signed: i128, moved: i128) {
    let deposit = Symbol::new(&s.env, "deposit");
    s.env.mock_auths(&[MockAuth {
        address: &s.owner,
        invoke: &MockAuthInvoke {
            contract: &s.tripwire.address,
            fn_name: "guarded_call",
            args: (&s.owner, &s.target, &deposit, s.deposit_args(signed)).into_val(&s.env),
            sub_invokes: &[MockAuthInvoke {
                contract: &s.target,
                fn_name: "deposit",
                args: s.deposit_args(signed),
                sub_invokes: &[MockAuthInvoke {
                    contract: &s.token.address,
                    fn_name: "transfer",
                    args: (&s.owner, &s.target, moved).into_val(&s.env),
                    sub_invokes: &[],
                }],
            }],
        },
    }]);
}

#[test]
fn owner_signature_covers_exactly_this_deposit() {
    let (s, vault) = vault_setup();
    s.approve();
    let call = |name: &str, args: Vec<Val>| {
        s.tripwire
            .try_guarded_call(&s.owner, &s.target, &Symbol::new(&s.env, name), &args)
            .map(|_| ())
            .map_err(|e| e.ok())
    };
    // Without a fitting signature Tripwire itself is refused by the host.
    let unsigned =
        |amount: i128| call("deposit", s.deposit_args(amount)).is_err_and(|e| e.is_none());
    sign_deposit(&s, 100, 100);
    assert!(unsigned(101));
    // The vault may not take an amount that the signature does not name.
    sign_deposit(&s, 100, 99);
    assert_eq!(
        call("deposit", s.deposit_args(100)),
        Err(Some(Error::TargetFailed))
    );
    s.env.set_auths(&[]);
    assert!(unsigned(100));
    // Also when the function itself asks nobody.
    let only_reads: Vec<Val> = (&s.owner,).into_val(&s.env);
    assert_eq!(call("credit", only_reads), Err(None));
    assert_eq!(s.balances(), (1_000, 0));

    sign_deposit(&s, 100, 100);
    assert_eq!(s.try_deposit(100), Ok(100));
    assert_eq!(vault.credit(&s.owner), 100);
}

#[test]
fn a_failed_call_moves_nothing() {
    let (s, vault) = vault_setup();
    s.approve();
    let call = |name: &str, args: Vec<Val>| {
        s.tripwire
            .try_guarded_call(&s.owner, &s.target, &Symbol::new(&s.env, name), &args)
            .map(|_| ())
            .map_err(|e| e.unwrap())
    };
    let more_than_the_owner_has = s.deposit_args(1_001);
    assert_eq!(
        call("deposit", more_than_the_owner_has),
        Err(Error::TargetFailed)
    );
    assert_eq!(
        call("no_such_function", vec![&s.env]),
        Err(Error::TargetFailed)
    );
    assert_eq!(s.balances(), (1_000, 0));
    assert_eq!(vault.credit(&s.owner), 0);
}
