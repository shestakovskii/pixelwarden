//! Demo payee: a contract that people pay into, whose admin can replace its code.
//! This is the version the payer reviewed and approved.
#![no_std]
use soroban_sdk::{contract, contractimpl, contracttype, Address, BytesN, Env};

#[contracttype]
enum Key {
    Admin,
}

#[contract]
pub struct DemoTill;

#[contractimpl]
impl DemoTill {
    pub fn __constructor(env: Env, admin: Address) {
        env.storage().instance().set(&Key::Admin, &admin);
    }

    pub fn version(_env: Env) -> u32 {
        1
    }

    /// Replaces the code. The address stays the same, and payers are not asked.
    #[allow(deprecated)] // the newer call could give this code another hash, and the recorded run names this one
    pub fn upgrade(env: Env, new_wasm_hash: BytesN<32>) {
        let admin: Address = env.storage().instance().get(&Key::Admin).unwrap();
        admin.require_auth();
        env.deployer().update_current_contract_wasm(new_wasm_hash);
    }
}
