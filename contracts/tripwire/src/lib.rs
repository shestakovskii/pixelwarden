//! Tripwire: approve a contract's code once, and transfers to that contract and
//! calls of its functions stop working if its code is replaced.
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
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Status {
    NotApproved,
    Unchanged,
    Changed,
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

#[contract]
pub struct Tripwire;

#[contractimpl]
impl Tripwire {
    /// Remembers that `owner` accepts `target` running exactly `reviewed_hash`.
    ///
    /// The caller passes the hash it reviewed, so a swap between the review and
    /// this transaction makes the approval fail instead of accepting new code.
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
        extend_ttl(&env, &key);
        Approved {
            owner,
            target,
            wasm_hash: reviewed_hash,
        }
        .publish(&env);
        Ok(())
    }

    /// Compares the approved code with the code running now. Needs no signature.
    pub fn check(env: Env, owner: Address, target: Address) -> Report {
        let approved = approved_hash(&env, &DataKey::Approval(owner, target.clone()));
        let current = wasm_hash(&target);
        let status = match &approved {
            None => Status::NotApproved,
            Some(_) if approved == current => Status::Unchanged,
            Some(_) => Status::Changed,
        };
        Report {
            status,
            approved,
            current,
        }
    }

    /// Moves `amount` of `token` straight from `owner` to `target`, but only if
    /// `target` still runs the approved code. Otherwise nothing moves.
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
        TokenClient::new(&env, &token).transfer(&owner, &target, &amount);
        Ok(())
    }

    /// Calls `function` of `target`, for example `deposit` of a vault, but only
    /// if `target` still runs the approved code. Returns what the target returned.
    ///
    /// The owner's signature covers this call, its arguments and every transfer
    /// inside it that needs the owner. A token allowance that the owner gave the
    /// target earlier needs no signature, so the target can still spend that.
    pub fn guarded_call(
        env: Env,
        owner: Address,
        target: Address,
        function: Symbol,
        args: Vec<Val>,
    ) -> Result<Val, Error> {
        owner.require_auth();
        require_approved_code(&env, &owner, &target)?;
        // The target numbers its errors itself, so its 2 must not look like CodeChanged.
        match env.try_invoke_contract::<Val, soroban_sdk::Error>(&target, &function, args) {
            Ok(Ok(answer)) => Ok(answer),
            _ => Err(Error::TargetFailed),
        }
    }

    /// Forgets the approval. Later guarded transfers to `target` and calls of it fail.
    pub fn revoke(env: Env, owner: Address, target: Address) -> Result<(), Error> {
        owner.require_auth();
        let key = DataKey::Approval(owner.clone(), target.clone());
        if !env.storage().persistent().has(&key) {
            return Err(Error::NotApproved);
        }
        env.storage().persistent().remove(&key);
        Revoked { owner, target }.publish(&env);
        Ok(())
    }
}

/// Fails unless `target` runs the code `owner` approved. Keeps the approval alive.
fn require_approved_code(env: &Env, owner: &Address, target: &Address) -> Result<(), Error> {
    let key = DataKey::Approval(owner.clone(), target.clone());
    let approved = approved_hash(env, &key).ok_or(Error::NotApproved)?;
    if wasm_hash(target) != Some(approved) {
        return Err(Error::CodeChanged);
    }
    extend_ttl(env, &key);
    Ok(())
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
