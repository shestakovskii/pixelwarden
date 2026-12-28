//! Demo vault: it credits only money that comes through its own `deposit`. Money sent
//! straight to its address gets no credit.
//! Its admin can replace the code, like in many real vaults.
#![no_std]
use soroban_sdk::{
    contract, contractimpl, contracttype, token::TokenClient, Address, BytesN, ContractExecutable,
    Env,
};

#[contracttype]
enum Key {
    Admin,
    Token,
    Credit(Address),
}

#[contract]
pub struct DemoVault;

#[contractimpl]
impl DemoVault {
    /// `token` is the only one the vault accepts.
    pub fn __constructor(env: Env, admin: Address, token: Address) {
        env.storage().instance().set(&Key::Admin, &admin);
        env.storage().instance().set(&Key::Token, &token);
    }

    /// Takes `amount` of the token from `from` and returns the credit `from` has now.
    pub fn deposit(env: Env, from: Address, amount: i128) -> i128 {
        from.require_auth();
        let token: Address = env.storage().instance().get(&Key::Token).unwrap();
        let vault = env.current_contract_address();
        TokenClient::new(&env, &token).transfer(&from, &vault, &amount);
        let credit = Self::credit(env.clone(), from.clone()) + amount;
        env.storage().persistent().set(&Key::Credit(from), &credit);
        credit
    }

    pub fn credit(env: Env, who: Address) -> i128 {
        env.storage()
            .persistent()
            .get(&Key::Credit(who))
            .unwrap_or(0)
    }

    /// Replaces the code. The address stays the same, and depositors are not asked.
    pub fn upgrade(env: Env, new_wasm_hash: BytesN<32>) {
        let admin: Address = env.storage().instance().get(&Key::Admin).unwrap();
        admin.require_auth();
        env.deployer()
            .update_current_contract(ContractExecutable::Wasm(new_wasm_hash));
    }
}
