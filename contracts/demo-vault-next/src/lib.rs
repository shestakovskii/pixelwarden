//! The next version of the demo vault. It keeps every credit, and depositors can take their money back.
#![no_std]
use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, panic_with_error, token::TokenClient,
    Address, BytesN, ContractExecutable, Env,
};

/// The same keys as in the first version, so what it has written stays valid.
#[contracttype]
enum Key {
    Admin,
    Token,
    Credit(Address),
}

#[contracterror]
#[derive(Clone, Copy, Debug, PartialEq)]
#[repr(u32)]
pub enum Error {
    BadAmount = 1,
    NotEnoughCredit = 2,
}

#[contract]
pub struct DemoVaultNext;

#[contractimpl]
impl DemoVaultNext {
    /// `token` is the only one the vault accepts.
    pub fn __constructor(env: Env, admin: Address, token: Address) {
        env.storage().instance().set(&Key::Admin, &admin);
        env.storage().instance().set(&Key::Token, &token);
    }

    /// Takes `amount` of the token from `from` and returns the credit `from` has now.
    pub fn deposit(env: Env, from: Address, amount: i128) -> i128 {
        from.require_auth();
        Self::token(&env).transfer(&from, env.current_contract_address(), &amount);
        let credit = Self::credit(env.clone(), from.clone()) + amount;
        env.storage().persistent().set(&Key::Credit(from), &credit);
        credit
    }

    /// Gives `amount` back to `to`, at most what it has put in, and returns the credit that is left.
    pub fn withdraw(env: Env, to: Address, amount: i128) -> i128 {
        to.require_auth();
        if amount <= 0 {
            panic_with_error!(&env, Error::BadAmount);
        }
        let credit = Self::credit(env.clone(), to.clone()) - amount;
        if credit < 0 {
            panic_with_error!(&env, Error::NotEnoughCredit);
        }
        env.storage()
            .persistent()
            .set(&Key::Credit(to.clone()), &credit);
        Self::token(&env).transfer(&env.current_contract_address(), &to, &amount);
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

    fn token(env: &Env) -> TokenClient<'_> {
        TokenClient::new(env, &env.storage().instance().get(&Key::Token).unwrap())
    }
}

#[cfg(test)]
mod test {
    extern crate std;
    use super::*;
    use soroban_sdk::{testutils::Address as _, token::StellarAssetClient};

    mod first {
        soroban_sdk::contractimport!(file = "../../wasm/demo_vault.wasm");
    }
    mod next {
        soroban_sdk::contractimport!(file = "../../wasm/demo_vault_next.wasm");
    }

    #[test]
    fn a_deposit_from_before_the_upgrade_can_be_taken_back() {
        let env = Env::default();
        env.mock_all_auths();
        let (admin, payer, other) = (
            Address::generate(&env),
            Address::generate(&env),
            Address::generate(&env),
        );
        let token = env
            .register_stellar_asset_contract_v2(admin.clone())
            .address();
        StellarAssetClient::new(&env, &token).mint(&payer, &10);
        let id = env.register(first::WASM, (&admin, &token));
        first::Client::new(&env, &id).deposit(&payer, &5);

        let hash = env.deployer().upload_contract_wasm(next::WASM);
        first::Client::new(&env, &id).upgrade(&hash);

        let vault = next::Client::new(&env, &id);
        assert_eq!(vault.credit(&payer), 5);
        assert_eq!(vault.deposit(&payer, &1), 6);
        assert_eq!(vault.withdraw(&payer, &4), 2);
        assert_eq!(TokenClient::new(&env, &token).balance(&payer), 8);
        // Nobody gets more than they put in, and nobody else gets anything.
        assert!(vault.try_withdraw(&payer, &3).is_err());
        assert!(vault.try_withdraw(&payer, &-1).is_err());
        assert!(vault.try_withdraw(&other, &1).is_err());
        assert_eq!(TokenClient::new(&env, &token).balance(&id), 2);
    }
}
