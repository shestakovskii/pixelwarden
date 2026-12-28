//! Targets are the real Wasm files from `wasm/`, so a swap here is a real swap.
extern crate std;

use super::*;
use soroban_sdk::{
    testutils::{
        storage::Persistent as _, Address as _, Events as _, Ledger as _, MockAuth, MockAuthInvoke,
    },
    token::StellarAssetClient,
    vec, ContractExecutable, ContractExecutableRef, Event as _, IntoVal, String, TryFromVal,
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

// --- Limits and the next version ---

impl Setup {
    fn limit(&self, per_payment: Option<i128>, per_day: Option<i128>, until: Option<u64>) {
        self.tripwire.set_limits(
            &self.owner,
            &self.target,
            &Some(self.limits(per_payment, per_day, until)),
        );
    }

    fn limits(
        &self,
        per_payment: Option<i128>,
        per_day: Option<i128>,
        until: Option<u64>,
    ) -> Limits {
        Limits {
            token: self.token.address.clone(),
            per_payment,
            per_day,
            until,
        }
    }

    fn at(&self, seconds: u64) {
        self.env.ledger().set_timestamp(seconds);
    }

    fn uploaded_next(&self) -> BytesN<32> {
        self.env.deployer().upload_contract_wasm(swapped::WASM)
    }
}

#[test]
fn a_payment_over_the_limit_moves_nothing() {
    let s = setup();
    s.approve();
    s.limit(Some(100), None, None);
    assert_eq!(s.try_pay(101), Err(Error::OverPaymentLimit));
    assert_eq!(s.balances(), (1_000, 0));
    assert_eq!(s.try_pay(100), Ok(()));
    assert_eq!(s.try_pay(100), Ok(()));
    assert_eq!(s.balances(), (800, 200));
}

#[test]
fn the_day_limit_adds_up_and_starts_again() {
    let s = setup();
    s.approve();
    s.at(1_000);
    s.limit(None, Some(150), None);
    assert_eq!(s.try_pay(100), Ok(()));
    assert_eq!(s.try_pay(51), Err(Error::OverDayLimit));
    assert_eq!(s.try_pay(50), Ok(()));
    let spent = || s.tripwire.terms(&s.owner, &s.target).1;
    assert_eq!(spent(), 150);
    s.at(1_000 + DAY_SECONDS - 1);
    assert_eq!(s.try_pay(1), Err(Error::OverDayLimit));
    s.at(1_000 + DAY_SECONDS);
    assert_eq!(spent(), 0);
    assert_eq!(s.try_pay(150), Ok(()));
    assert_eq!(s.balances(), (700, 300));
}

#[test]
fn a_day_limit_cannot_be_escaped_by_setting_it_again() {
    let s = setup();
    s.approve();
    s.limit(None, Some(100), None);
    assert_eq!(s.try_pay(100), Ok(()));
    s.limit(None, Some(100), None);
    assert_eq!(s.try_pay(1), Err(Error::OverDayLimit));
    assert_eq!(s.try_pay(i128::MAX), Err(Error::OverDayLimit));
}

#[test]
fn an_approval_ends_when_its_time_is_over() {
    let s = setup();
    s.at(1_000);
    s.approve();
    s.limit(None, None, Some(2_000));
    s.at(1_999);
    assert_eq!(s.try_pay(100), Ok(()));
    s.at(2_000);
    assert_eq!(s.try_pay(100), Err(Error::Expired));
    // Approving the code again does not lift the limits, only the owner's own word does.
    s.approve();
    assert_eq!(s.try_pay(100), Err(Error::Expired));
    s.tripwire.set_limits(&s.owner, &s.target, &None);
    assert_eq!(s.try_pay(100), Ok(()));
}

#[test]
fn limits_name_one_token() {
    let s = setup();
    s.approve();
    let other = s
        .env
        .register_stellar_asset_contract_v2(Address::generate(&s.env))
        .address();
    StellarAssetClient::new(&s.env, &other).mint(&s.owner, &100);
    s.limit(Some(100), None, None);
    assert_eq!(
        s.tripwire
            .try_guarded_transfer(&s.owner, &other, &s.target, &10),
        Err(Ok(Error::OtherToken))
    );
    assert_eq!(TokenClient::new(&s.env, &other).balance(&s.owner), 100);
}

#[test]
fn useless_limits_are_refused() {
    let s = setup();
    s.at(1_000);
    for limits in [
        s.limits(Some(0), None, None),
        s.limits(None, Some(-1), None),
        s.limits(None, None, Some(1_000)),
    ] {
        assert_eq!(
            s.tripwire
                .try_set_limits(&s.owner, &s.target, &Some(limits)),
            Err(Ok(Error::InvalidLimits))
        );
    }
    assert_eq!(s.tripwire.terms(&s.owner, &s.target).0, None);
}

#[test]
fn a_deposit_counts_against_the_limits() {
    let (s, vault) = vault_setup();
    s.approve();
    s.limit(Some(100), Some(150), None);
    assert_eq!(s.try_deposit(101), Err(Error::OverPaymentLimit));
    assert_eq!(s.balances(), (1_000, 0));
    assert_eq!(vault.credit(&s.owner), 0);
    assert_eq!(s.try_deposit(100), Ok(100));
    // A transfer and a deposit share the same day.
    assert_eq!(s.try_pay(51), Err(Error::OverDayLimit));
    assert_eq!(s.try_deposit(51), Err(Error::OverDayLimit));
    assert_eq!(s.try_deposit(50), Ok(150));
}

#[test]
fn a_next_version_takes_over_without_a_new_approval() {
    let s = setup();
    s.approve();
    s.tripwire
        .approve_next(&s.owner, &s.target, &s.uploaded_next(), &0);
    // The approved code still works, the next one is only accepted.
    assert_eq!(s.try_pay(100), Ok(()));
    let new_hash = s.swap_code();
    assert_eq!(s.status(), Status::NextAccepted);
    assert_eq!(s.try_pay(100), Ok(()));
    let report = s.tripwire.check(&s.owner, &s.target);
    assert_eq!(report.status, Status::Unchanged);
    assert_eq!(report.approved, Some(new_hash));
    assert_eq!(s.tripwire.terms(&s.owner, &s.target).2, None);
    // There is no way back to the old code.
    s.env
        .register_at(&s.target, till::WASM, (Address::generate(&s.env),));
    assert_eq!(s.try_pay(100), Err(Error::CodeChanged));
}

#[test]
fn a_next_version_waits_for_its_time() {
    let s = setup();
    s.at(1_000);
    s.approve();
    s.tripwire
        .approve_next(&s.owner, &s.target, &s.uploaded_next(), &2_000);
    s.swap_code();
    assert_eq!(s.status(), Status::Changed);
    assert_eq!(s.try_pay(100), Err(Error::NextTooEarly));
    s.at(2_000);
    assert_eq!(s.try_pay(100), Ok(()));
}

#[test]
fn a_withdrawn_or_other_next_version_is_refused() {
    let s = setup();
    assert_eq!(
        s.tripwire
            .try_approve_next(&s.owner, &s.target, &s.hash, &0),
        Err(Ok(Error::NotApproved))
    );
    s.approve();
    assert_eq!(
        s.tripwire.try_withdraw_next(&s.owner, &s.target),
        Err(Ok(Error::NoNext))
    );
    let next = s.uploaded_next();
    s.tripwire.approve_next(&s.owner, &s.target, &next, &0);
    s.tripwire.withdraw_next(&s.owner, &s.target);
    s.swap_code();
    assert_eq!(s.try_pay(100), Err(Error::CodeChanged));

    let s = setup();
    s.approve();
    let other = BytesN::from_array(&s.env, &[7; 32]);
    s.tripwire.approve_next(&s.owner, &s.target, &other, &0);
    s.swap_code();
    assert_eq!(s.try_pay(100), Err(Error::CodeChanged));
}

#[test]
fn a_new_approval_forgets_the_next_version_and_revoking_forgets_all() {
    let s = setup();
    s.approve();
    let next = s.uploaded_next();
    s.tripwire.approve_next(&s.owner, &s.target, &next, &0);
    s.limit(Some(100), Some(100), None);
    s.approve();
    let (limits, _, next_version) = s.tripwire.terms(&s.owner, &s.target);
    assert_eq!(next_version, None);
    assert!(limits.is_some());

    s.tripwire.approve_next(&s.owner, &s.target, &next, &0);
    assert_eq!(s.try_pay(100), Ok(()));
    s.tripwire.revoke(&s.owner, &s.target);
    assert_eq!(s.tripwire.terms(&s.owner, &s.target), (None, 0, None));
}

#[test]
fn limits_and_next_versions_need_the_owner_signature() {
    let s = setup();
    s.approve();
    s.tripwire.approve_next(&s.owner, &s.target, &s.hash, &0);
    s.env.set_auths(&[]);
    let limits = Some(s.limits(Some(1), None, None));
    let refused = |failed: bool| assert!(failed);
    refused(
        s.tripwire
            .try_set_limits(&s.owner, &s.target, &limits)
            .is_err_and(|e| e.is_err()),
    );
    refused(
        s.tripwire
            .try_approve_next(&s.owner, &s.target, &s.hash, &0)
            .is_err_and(|e| e.is_err()),
    );
    refused(
        s.tripwire
            .try_withdraw_next(&s.owner, &s.target)
            .is_err_and(|e| e.is_err()),
    );
}

#[test]
fn limits_and_next_versions_publish_events() {
    let s = setup();
    s.approve();
    let limits = Some(s.limits(Some(100), None, None));
    s.tripwire.set_limits(&s.owner, &s.target, &limits);
    let set = LimitsSet {
        owner: s.owner.clone(),
        target: s.target.clone(),
        limits,
    };
    let own = || s.env.events().all().filter_by_contract(&s.tripwire.address);
    assert_eq!(own(), [set.to_xdr(&s.env, &s.tripwire.address)]);

    let next = s.uploaded_next();
    s.tripwire.approve_next(&s.owner, &s.target, &next, &5);
    let set = NextSet {
        owner: s.owner.clone(),
        target: s.target.clone(),
        next: Some(Next {
            wasm_hash: next.clone(),
            not_before: 5,
        }),
    };
    assert_eq!(own(), [set.to_xdr(&s.env, &s.tripwire.address)]);

    s.at(5);
    s.swap_code();
    assert_eq!(s.try_pay(10), Ok(()));
    let taken = NextAccepted {
        owner: s.owner.clone(),
        target: s.target.clone(),
        wasm_hash: next,
    };
    assert_eq!(own(), [taken.to_xdr(&s.env, &s.tripwire.address)]);
}

/// A target that asks for an allowance instead of taking money at once.
#[contract]
struct Borrower;

#[contractimpl]
impl Borrower {
    pub fn borrow(env: Env, owner: Address, token: Address, amount: i128) {
        TokenClient::new(&env, &token).approve(
            &owner,
            &env.current_contract_address(),
            &amount,
            &100,
        );
    }
}

#[test]
fn with_limits_a_call_cannot_leave_an_allowance_behind() {
    let mut s = setup();
    s.target = s.env.register(Borrower, ());
    s.hash = s
        .tripwire
        .check(&s.owner, &s.target)
        .current
        .expect("a contract of the test has a code hash too");
    s.approve();
    let borrow = |amount: i128| {
        let args: Vec<Val> = (&s.owner, &s.token.address, amount).into_val(&s.env);
        s.tripwire
            .try_guarded_call(&s.owner, &s.target, &Symbol::new(&s.env, "borrow"), &args)
            .map(|_| ())
            .map_err(|e| e.unwrap())
    };
    s.limit(None, Some(100), None);
    assert_eq!(borrow(500), Err(Error::AllowanceGrew));
    assert_eq!(s.token.allowance(&s.owner, &s.target), 0);
    // Without limits the owner's signature alone decides, and taking an allowance back is always fine.
    s.tripwire.set_limits(&s.owner, &s.target, &None);
    assert_eq!(borrow(500), Ok(()));
    s.limit(None, Some(100), None);
    assert_eq!(borrow(0), Ok(()));
    assert_eq!(s.token.allowance(&s.owner, &s.target), 0);
}

#[test]
fn a_deposit_follows_time_and_next_version_too() {
    let (s, _vault) = vault_setup();
    s.at(1_000);
    s.approve();
    s.limit(None, None, Some(2_000));
    s.at(2_000);
    assert_eq!(s.try_deposit(100), Err(Error::Expired));
    s.tripwire.set_limits(&s.owner, &s.target, &None);

    // The next version has no such function: the call fails, so it is not accepted yet either.
    s.tripwire
        .approve_next(&s.owner, &s.target, &s.uploaded_next(), &3_000);
    s.swap_code();
    s.at(2_999);
    assert_eq!(s.try_deposit(100), Err(Error::NextTooEarly));
    s.at(3_000);
    assert_eq!(s.try_deposit(100), Err(Error::TargetFailed));
    assert_eq!(s.status(), Status::NextAccepted);
    let version = s.tripwire.guarded_call(
        &s.owner,
        &s.target,
        &Symbol::new(&s.env, "version"),
        &vec![&s.env],
    );
    assert_eq!(u32::try_from_val(&s.env, &version), Ok(2));
    assert_eq!(s.status(), Status::Unchanged);
}

#[test]
fn another_token_or_lifted_limits_begin_a_new_day() {
    let s = setup();
    s.approve();
    s.limit(None, Some(100), None);
    assert_eq!(s.try_pay(100), Ok(()));
    let spent = || s.tripwire.terms(&s.owner, &s.target).1;
    assert_eq!(spent(), 100);
    let mut other = s.limits(None, Some(100), None);
    other.token = Address::generate(&s.env);
    s.tripwire.set_limits(&s.owner, &s.target, &Some(other));
    assert_eq!(spent(), 0);
    s.limit(None, Some(100), None);
    assert_eq!(s.try_pay(100), Ok(()));
    s.tripwire.set_limits(&s.owner, &s.target, &None);
    assert_eq!(spent(), 0);
}
