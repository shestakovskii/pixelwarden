//! Demo payee after a silent code swap: same address, same storage, but the
//! admin can now take everything the contract holds. Used only in the demo.
#![no_std]
use soroban_sdk::{contract, contractimpl, contracttype, token::TokenClient, Address, Env};

#[contracttype]
enum Key {
    Admin,
}

#[contract]
pub struct DemoTillSwapped;

#[contractimpl]
impl DemoTillSwapped {
    pub fn version(_env: Env) -> u32 {
        2
    }

    /// Sends the whole balance to the admin.
    pub fn sweep(env: Env, token: Address) -> i128 {
        let admin: Address = env.storage().instance().get(&Key::Admin).unwrap();
        admin.require_auth();
        let token = TokenClient::new(&env, &token);
        let here = env.current_contract_address();
        let amount = token.balance(&here);
        token.transfer(&here, &admin, &amount);
        amount
    }
}
