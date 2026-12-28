//! Tripwire: approve a contract's code once, and transfers to that contract and
//! calls of its functions stop working if its code is replaced. An approval can
//! also have limits, and the next version of the code can be accepted in advance.
//!
//! The contract has no admin, no upgrade function and never holds tokens. Never
//! give it tokens or rights: anyone can make it call a target they approved.
#![no_std]
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token::TokenClient,
    Address, BytesN, Env, Executable, Symbol, Val, Vec,
};

/// One day at one ledger every 5 seconds.
const DAY: u32 = 17_280;
/// Each approval, guarded transfer and guarded call keeps the entries alive for 120 days,
/// but pays for an extension at most once a day.
const TTL_EXTEND_TO: u32 = 120 * DAY;
const TTL_THRESHOLD: u32 = TTL_EXTEND_TO - DAY;
/// How long one daily limit lasts, counted from the first payment under it.
const DAY_SECONDS: u64 = 86_400;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    /// The owner has no approval for this target.
    NotApproved = 1,
    /// The target runs different code from the code the owner approved.
    CodeChanged = 2,
    /// The target is an account, a built-in asset contract, or does not exist.
    NotWasmContract = 3,
    /// At approval time the target was not running the code the owner reviewed.
    UnexpectedCode = 4,
    /// The amount must be greater than zero.
    InvalidAmount = 5,
    /// The target runs the approved code, but the called function failed.
    TargetFailed = 6,
    /// The time the owner set for this approval has run out.
    Expired = 7,
    /// More than the owner allows in one payment.
    OverPaymentLimit = 8,
    /// More than the owner allows in one day.
    OverDayLimit = 9,
    /// The owner's limits name another token.
    OtherToken = 10,
    /// The target already runs the next version, but the owner accepts it only later.
    NextTooEarly = 11,
    /// A limit must be greater than zero, and its end must lie in the future.
    InvalidLimits = 12,
    /// There is no next version to withdraw.
    NoNext = 13,
    /// With limits set, the call tried to let the target spend more of the token later.
    AllowanceGrew = 14,
}

/// What an owner allows for one target, besides its code. All parts are optional.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Limits {
    /// The only token that `guarded_transfer` may move, and the one that is counted.
    pub token: Address,
    pub per_payment: Option<i128>,
    /// A day begins with its first payment and ends 24 hours later, so two payments
    /// around its end may together be more than this.
    pub per_day: Option<i128>,
    /// Unix time in seconds. From then on nothing passes through Tripwire.
    pub until: Option<u64>,
}

/// A version of the code that the owner accepted before the target runs it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Next {
    pub wasm_hash: BytesN<32>,
    /// Unix time in seconds. Until then the new code counts as changed.
    pub not_before: u64,
}

/// What has been paid since the day began with its first payment.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Spent {
    pub since: u64,
    pub amount: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Status {
    NotApproved,
    Unchanged,
    Changed,
    /// The target runs the next version, and the owner accepts it already.
    NextAccepted,
}

/// Everything a wallet needs to explain the state of one approval.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Report {
    pub status: Status,
    pub approved: Option<BytesN<32>>,
    /// `None` if the target is not a Wasm contract or does not exist.
    pub current: Option<BytesN<32>>,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    /// (owner, target) -> approved Wasm hash
    Approval(Address, Address),
    /// (owner, target) -> `Limits`
    Limits(Address, Address),
    /// (owner, target) -> `Spent`
    Spent(Address, Address),
    /// (owner, target) -> `Next`
    Next(Address, Address),
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Approved {
    #[topic]
    pub owner: Address,
    #[topic]
    pub target: Address,
    pub wasm_hash: BytesN<32>,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Revoked {
    #[topic]
    pub owner: Address,
    #[topic]
    pub target: Address,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LimitsSet {
    #[topic]
    pub owner: Address,
    #[topic]
    pub target: Address,
    pub limits: Option<Limits>,
}

/// `next` is `None` when the owner has withdrawn it.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NextSet {
    #[topic]
    pub owner: Address,
    #[topic]
    pub target: Address,
    pub next: Option<Next>,
}

/// The first payment after the change: the next version is now the approved one.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NextAccepted {
    #[topic]
    pub owner: Address,
    #[topic]
    pub target: Address,
    pub wasm_hash: BytesN<32>,
}

#[contract]
pub struct Tripwire;

#[contractimpl]
impl Tripwire {
    /// Remembers that `owner` accepts `target` running exactly `reviewed_hash`.
    ///
    /// The caller passes the hash it reviewed, so a swap between the review and
    /// this transaction makes the approval fail instead of accepting new code.
    /// Limits stay as they are. A next version accepted earlier is forgotten.
    pub fn approve(
        env: Env,
        owner: Address,
        target: Address,
        reviewed_hash: BytesN<32>,
    ) -> Result<(), Error> {
        owner.require_auth();
        let current = wasm_hash(&target).ok_or(Error::NotWasmContract)?;
        if current != reviewed_hash {
            return Err(Error::UnexpectedCode);
        }
        let key = DataKey::Approval(owner.clone(), target.clone());
        env.storage().persistent().set(&key, &reviewed_hash);
        env.storage()
            .persistent()
            .remove(&DataKey::Next(owner.clone(), target.clone()));
        extend_ttl(&env, &key);
        Approved {
            owner,
            target,
            wasm_hash: reviewed_hash,
        }
        .publish(&env);
        Ok(())
    }

    /// Sets what `owner` allows for `target`, or lifts it with `None`. It can be done
    /// before the approval, so there is no moment without limits. What was paid
    /// today still counts, unless the limits name another token now or were lifted.
    pub fn set_limits(
        env: Env,
        owner: Address,
        target: Address,
        limits: Option<Limits>,
    ) -> Result<(), Error> {
        owner.require_auth();
        let key = DataKey::Limits(owner.clone(), target.clone());
        let store = env.storage().persistent();
        let before: Option<Limits> = store.get(&key);
        match &limits {
            Some(new) => {
                let positive = |limit: Option<i128>| limit.is_none_or(|value| value > 0);
                let ahead = new.until.is_none_or(|end| end > env.ledger().timestamp());
                if !positive(new.per_payment) || !positive(new.per_day) || !ahead {
                    return Err(Error::InvalidLimits);
                }
                if before.is_some_and(|old| old.token != new.token) {
                    store.remove(&DataKey::Spent(owner.clone(), target.clone()));
                }
                store.set(&key, new);
                extend_ttl(&env, &key);
            }
            None => {
                store.remove(&key);
                store.remove(&DataKey::Spent(owner.clone(), target.clone()));
            }
        }
        LimitsSet {
            owner,
            target,
            limits,
        }
        .publish(&env);
        Ok(())
    }

    /// Accepts the next version of the code before `target` runs it. The approved
    /// code keeps working. From `not_before` on, the first guarded payment that meets
    /// the next version makes it the approved one; the old code is refused from then on.
    pub fn approve_next(
        env: Env,
        owner: Address,
        target: Address,
        next_hash: BytesN<32>,
        not_before: u64,
    ) -> Result<(), Error> {
        owner.require_auth();
        if approved_hash(&env, &DataKey::Approval(owner.clone(), target.clone())).is_none() {
            return Err(Error::NotApproved);
        }
        let key = DataKey::Next(owner.clone(), target.clone());
        let next = Next {
            wasm_hash: next_hash,
            not_before,
        };
        env.storage().persistent().set(&key, &next);
        extend_ttl(&env, &key);
        NextSet {
            owner,
            target,
            next: Some(next),
        }
        .publish(&env);
        Ok(())
    }

    /// Takes the next version back, as long as no payment has met it.
    pub fn withdraw_next(env: Env, owner: Address, target: Address) -> Result<(), Error> {
        owner.require_auth();
        let key = DataKey::Next(owner.clone(), target.clone());
        if !env.storage().persistent().has(&key) {
            return Err(Error::NoNext);
        }
        env.storage().persistent().remove(&key);
        NextSet {
            owner,
            target,
            next: None,
        }
        .publish(&env);
        Ok(())
    }

    /// Compares the approved code with the code running now. Needs no signature.
    /// It says nothing about the limits: a payment may still be refused, see `terms`.
    pub fn check(env: Env, owner: Address, target: Address) -> Report {
        let store = env.storage().persistent();
        let approved = approved_hash(&env, &DataKey::Approval(owner.clone(), target.clone()));
        let next: Option<Next> = store.get(&DataKey::Next(owner, target.clone()));
        let current = wasm_hash(&target);
        let status = match (&approved, &next) {
            (None, _) => Status::NotApproved,
            _ if approved == current => Status::Unchanged,
            (_, Some(next))
                if current.as_ref() == Some(&next.wasm_hash)
                    && env.ledger().timestamp() >= next.not_before =>
            {
                Status::NextAccepted
            }
            _ => Status::Changed,
        };
        Report {
            status,
            approved,
            current,
        }
    }

    /// What else the owner has set for `target`: the limits, what already counts against
    /// the limit of this day, and the next version. Needs no signature.
    pub fn terms(
        env: Env,
        owner: Address,
        target: Address,
    ) -> (Option<Limits>, i128, Option<Next>) {
        let store = env.storage().persistent();
        (
            store.get(&DataKey::Limits(owner.clone(), target.clone())),
            spent_today(&env, &DataKey::Spent(owner.clone(), target.clone())).amount,
            store.get(&DataKey::Next(owner, target)),
        )
    }

    /// Moves `amount` of `token` straight from `owner` to `target`, but only if
    /// `target` still runs the approved code and the owner's limits allow it.
    /// Otherwise nothing moves.
    pub fn guarded_transfer(
        env: Env,
        owner: Address,
        token: Address,
        target: Address,
        amount: i128,
    ) -> Result<(), Error> {
        owner.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        require_approved_code(&env, &owner, &target)?;
        if let Some(limits) = open_limits(&env, &owner, &target)? {
            if limits.token != token {
                return Err(Error::OtherToken);
            }
            count(&env, &owner, &target, &limits, amount)?;
        }
        TokenClient::new(&env, &token).transfer(&owner, &target, &amount);
        Ok(())
    }

    /// Calls `function` of `target`, for example `deposit` of a vault, but only
    /// if `target` still runs the approved code. Returns what the target returned.
    ///
    /// The owner's signature covers this call, its arguments and every transfer
    /// inside it that needs the owner. A token allowance that the owner gave the
    /// target earlier needs no signature, so the target can still spend that.
    ///
    /// With limits, what the owner has less of the limited token after the call is
    /// what the call has cost. The call fails if it gives the target a larger allowance
    /// of that token. Other tokens and allowances for others are not looked at.
    pub fn guarded_call(
        env: Env,
        owner: Address,
        target: Address,
        function: Symbol,
        args: Vec<Val>,
    ) -> Result<Val, Error> {
        owner.require_auth();
        require_approved_code(&env, &owner, &target)?;
        let limits = open_limits(&env, &owner, &target)?;
        let state = |limits: &Limits| {
            let token = TokenClient::new(&env, &limits.token);
            (token.balance(&owner), token.allowance(&owner, &target))
        };
        let before = limits.as_ref().map(state);
        // The target numbers its errors itself, so its 2 must not look like CodeChanged.
        let answer = env
            .try_invoke_contract::<Val, soroban_sdk::Error>(&target, &function, args)
            .ok()
            .and_then(Result::ok)
            .ok_or(Error::TargetFailed)?;
        if let (Some(limits), Some((had, allowed))) = (limits, before) {
            let (has, allows) = state(&limits);
            if allows > allowed {
                return Err(Error::AllowanceGrew);
            }
            let cost = had.saturating_sub(has);
            if cost > 0 {
                count(&env, &owner, &target, &limits, cost)?;
            }
        }
        Ok(answer)
    }

    /// Forgets the approval, its limits and its next version. Later guarded transfers
    /// to `target` and calls of it fail.
    pub fn revoke(env: Env, owner: Address, target: Address) -> Result<(), Error> {
        owner.require_auth();
        let key = DataKey::Approval(owner.clone(), target.clone());
        if !env.storage().persistent().has(&key) {
            return Err(Error::NotApproved);
        }
        let store = env.storage().persistent();
        store.remove(&key);
        store.remove(&DataKey::Limits(owner.clone(), target.clone()));
        store.remove(&DataKey::Spent(owner.clone(), target.clone()));
        store.remove(&DataKey::Next(owner.clone(), target.clone()));
        Revoked { owner, target }.publish(&env);
        Ok(())
    }
}

/// Fails unless `target` runs the code `owner` approved, or the next version the owner
/// accepted, which then becomes the approved one. Keeps the approval alive.
fn require_approved_code(env: &Env, owner: &Address, target: &Address) -> Result<(), Error> {
    let key = DataKey::Approval(owner.clone(), target.clone());
    let approved = approved_hash(env, &key).ok_or(Error::NotApproved)?;
    // Read even when it is not needed: a transaction names in advance what it reads. One that
    // was signed before the code changed could not look here, and would fail without a reason.
    let next_key = DataKey::Next(owner.clone(), target.clone());
    let next: Option<Next> = env.storage().persistent().get(&next_key);
    let current = wasm_hash(target).ok_or(Error::CodeChanged)?;
    if current != approved {
        accept_next(env, owner, target, current, next)?;
    }
    extend_ttl(env, &key);
    Ok(())
}

fn accept_next(
    env: &Env,
    owner: &Address,
    target: &Address,
    current: BytesN<32>,
    next: Option<Next>,
) -> Result<(), Error> {
    let next = next.ok_or(Error::CodeChanged)?;
    if next.wasm_hash != current {
        return Err(Error::CodeChanged);
    }
    if env.ledger().timestamp() < next.not_before {
        return Err(Error::NextTooEarly);
    }
    let store = env.storage().persistent();
    store.set(&DataKey::Approval(owner.clone(), target.clone()), &current);
    store.remove(&DataKey::Next(owner.clone(), target.clone()));
    NextAccepted {
        owner: owner.clone(),
        target: target.clone(),
        wasm_hash: current,
    }
    .publish(env);
    Ok(())
}

/// The owner's limits for this target, if there are any. Fails when their time is over.
fn open_limits(env: &Env, owner: &Address, target: &Address) -> Result<Option<Limits>, Error> {
    let key = DataKey::Limits(owner.clone(), target.clone());
    let limits: Option<Limits> = env.storage().persistent().get(&key);
    if let Some(limits) = &limits {
        if limits
            .until
            .is_some_and(|end| env.ledger().timestamp() >= end)
        {
            return Err(Error::Expired);
        }
        extend_ttl(env, &key);
    }
    Ok(limits)
}

/// Adds a payment to what was paid today, or fails when it is more than the owner allows.
fn count(
    env: &Env,
    owner: &Address,
    target: &Address,
    limits: &Limits,
    amount: i128,
) -> Result<(), Error> {
    if limits.per_payment.is_some_and(|most| amount > most) {
        return Err(Error::OverPaymentLimit);
    }
    let key = DataKey::Spent(owner.clone(), target.clone());
    let mut spent = spent_today(env, &key);
    spent.amount = spent
        .amount
        .checked_add(amount)
        .ok_or(Error::OverDayLimit)?;
    if limits.per_day.is_some_and(|most| spent.amount > most) {
        return Err(Error::OverDayLimit);
    }
    env.storage().persistent().set(&key, &spent);
    extend_ttl(env, &key);
    Ok(())
}

/// What was paid since the day began. A day begins with the first payment after the last one ended.
fn spent_today(env: &Env, key: &DataKey) -> Spent {
    let now = env.ledger().timestamp();
    env.storage()
        .persistent()
        .get(key)
        .filter(|spent: &Spent| now < spent.since.saturating_add(DAY_SECONDS))
        .unwrap_or(Spent {
            since: now,
            amount: 0,
        })
}

fn approved_hash(env: &Env, key: &DataKey) -> Option<BytesN<32>> {
    env.storage().persistent().get(key)
}

/// The hash of the code `target` runs right now, or `None` if it has no Wasm.
fn wasm_hash(target: &Address) -> Option<BytesN<32>> {
    match target.executable() {
        Some(Executable::Wasm(hash)) => Some(hash),
        _ => None,
    }
}

fn extend_ttl(env: &Env, key: &DataKey) {
    env.storage()
        .persistent()
        .extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND_TO);
    env.storage()
        .instance()
        .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

#[cfg(test)]
mod test;
