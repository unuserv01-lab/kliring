#![no_std]
// Isolated deployment canary. Never receives or references a KLIRING book.
use soroban_sdk::{contract, contractimpl, symbol_short, Symbol};
#[contract]
pub struct Hello;
#[contractimpl]
impl Hello {
    pub fn hello() -> Symbol {
        symbol_short!("hello")
    }
}
