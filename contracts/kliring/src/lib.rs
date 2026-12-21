#![no_std]
mod kernel;
mod types;
use soroban_sdk::{contract, contractimpl, xdr::ToXdr, Address, BytesN, Env, Symbol, Vec};
pub use types::*;
#[contract]
pub struct Kliring;
fn load(e: &Env) -> Option<State> {
    e.storage().instance().get(&Key::State)
}
fn store(e: &Env, s: &State) {
    e.storage().instance().set(&Key::State, s)
}
fn book_id(e: &Env, b: &Book) -> BytesN<32> {
    e.crypto()
        .sha256(
            &(
                Symbol::new(e, "KLIRING_V1"),
                e.ledger().network_id(),
                e.current_contract_address(),
                b.clone(),
            )
                .to_xdr(e),
        )
        .into()
}
fn bid_id(e: &Env, h: &BytesN<32>, a: &Address, p: &Vec<Cycle>) -> BytesN<32> {
    e.crypto()
        .sha256(
            &(
                Symbol::new(e, "KLIRING_BID_V1"),
                h.clone(),
                a.clone(),
                p.clone(),
            )
                .to_xdr(e),
        )
        .into()
}
fn current(s: &State, t: u64) -> Phase {
    match s.terminal {
        Terminal::Cancelled => return Phase::Cancelled,
        Terminal::Expired => return Phase::Expired,
        Terminal::Applied => return Phase::Applied,
        Terminal::Open => (),
    }
    if t >= s.book.apply_end {
        return Phase::Expired;
    }
    if s.consents.iter().any(|m| m.status != Consent::Active) {
        return if t < s.book.grant_end {
            Phase::Collecting
        } else {
            Phase::Expired
        };
    }
    if t < s.book.bid_end {
        Phase::Bidding
    } else if !s.best.is_empty() {
        Phase::Executable
    } else {
        Phase::Expired
    }
}
fn open(e: &Env, h: &BytesN<32>) -> Result<(State, Phase), Error> {
    let s = load(e).ok_or(Error::WrongPhase)?;
    if s.book_hash != *h {
        return Err(Error::WrongBook);
    }
    let p = current(&s, e.ledger().timestamp());
    match p {
        Phase::Applied => Err(Error::AlreadyApplied),
        Phase::Cancelled => Err(Error::Revoked),
        Phase::Expired => Err(Error::Expired),
        _ => Ok((s, p)),
    }
}
#[contractimpl]
impl Kliring {
    pub fn __constructor(env: Env, registrar: Address) {
        env.storage().instance().set(&Key::Registrar, &registrar);
    }
    pub fn register_book(env: Env, book: Book) -> Result<BytesN<32>, Error> {
        let a: Address = env
            .storage()
            .instance()
            .get(&Key::Registrar)
            .ok_or(Error::WrongPhase)?;
        a.require_auth();
        if env.storage().instance().has(&Key::State) {
            return Err(Error::AlreadyRegistered);
        }
        kernel::validate(&book, env.ledger().timestamp())?;
        let hash = book_id(&env, &book);
        let mut consents = Vec::new(&env);
        let mut remaining = Vec::new(&env);
        for _ in 0..book.members.len() {
            consents.push_back(Mandate {
                cap: 0,
                used: 0,
                status: Consent::Missing,
            })
        }
        for e in book.edges.iter() {
            remaining.push_back(e.amount)
        }
        let event = BookRegistered {
            hash: hash.clone(),
            n: book.members.len(),
            m: book.edges.len(),
        };
        store(
            &env,
            &State {
                book,
                book_hash: hash.clone(),
                consents,
                remaining,
                best: Vec::new(&env),
                terminal: Terminal::Open,
            },
        );
        event.publish(&env);
        Ok(hash)
    }
    pub fn grant(env: Env, index: u32, expected_book: BytesN<32>, cap: i128) -> Result<(), Error> {
        let (mut s, p) = open(&env, &expected_book)?;
        s.book
            .members
            .get(index)
            .ok_or(Error::BadIndex)?
            .require_auth();
        if s.consents.get(index).ok_or(Error::BadIndex)?.status != Consent::Missing {
            return Err(Error::DuplicateGrant);
        }
        if p != Phase::Collecting {
            return Err(Error::WrongPhase);
        }
        kernel::amount(cap)?;
        s.consents.set(
            index,
            Mandate {
                cap,
                used: 0,
                status: Consent::Active,
            },
        );
        store(&env, &s);
        Granted { index, cap }.publish(&env);
        Ok(())
    }
    pub fn revoke(env: Env, index: u32, expected_book: BytesN<32>) -> Result<(), Error> {
        let (mut s, _) = open(&env, &expected_book)?;
        s.book
            .members
            .get(index)
            .ok_or(Error::BadIndex)?
            .require_auth();
        let mut c = s.consents.get(index).ok_or(Error::BadIndex)?;
        if c.status != Consent::Active {
            return Err(Error::IncompleteConsent);
        }
        c.status = Consent::Revoked;
        s.consents.set(index, c);
        s.terminal = Terminal::Cancelled;
        store(&env, &s);
        Revoked { index }.publish(&env);
        Ok(())
    }
    pub fn offer(
        env: Env,
        solver: Address,
        expected_book: BytesN<32>,
        cycles: Vec<Cycle>,
    ) -> Result<i128, Error> {
        let (mut s, p) = open(&env, &expected_book)?;
        if p == Phase::Collecting {
            return Err(Error::IncompleteConsent);
        }
        if p != Phase::Bidding {
            return Err(Error::WrongPhase);
        }
        solver.require_auth();
        let score = kernel::evaluate(&s, &cycles)?.score;
        if s.best.get(0).is_some_and(|b| b.score >= score) {
            return Err(Error::NotImproved);
        }
        let id = bid_id(&env, &s.book_hash, &solver, &cycles);
        s.best = soroban_sdk::vec![
            &env,
            Bid {
                solver: solver.clone(),
                cycles,
                score,
                id: id.clone(),
            }
        ];
        store(&env, &s);
        BestChanged {
            solver,
            bid_id: id,
            score,
        }
        .publish(&env);
        Ok(score)
    }
    pub fn apply_cycle(
        env: Env,
        expected_book: BytesN<32>,
        expected_bid: BytesN<32>,
    ) -> Result<Receipt, Error> {
        let (mut s, p) = open(&env, &expected_book)?;
        let b = s.best.get(0).ok_or(Error::NoBid)?;
        if p != Phase::Executable {
            return Err(Error::WrongPhase);
        }
        if b.id != expected_bid || bid_id(&env, &s.book_hash, &b.solver, &b.cycles) != b.id {
            return Err(Error::StaleBid);
        }
        let r = kernel::evaluate(&s, &b.cycles)?;
        if r.score != b.score {
            return Err(Error::ScoreMismatch);
        }
        let receipt = Receipt {
            winner: b.solver.clone(),
            bid_id: b.id.clone(),
            score: r.score,
            gross_after: r.gross_after,
        };
        s.remaining = r.remaining;
        for i in 0..s.consents.len() {
            let mut m = s.consents.get(i).ok_or(Error::BadIndex)?;
            m.status = Consent::Consumed;
            m.used = r.used[i as usize];
            s.consents.set(i, m)
        }
        s.terminal = Terminal::Applied;
        store(&env, &s);
        Applied {
            bid_id: expected_bid,
            score: r.score,
            gross_after: r.gross_after,
        }
        .publish(&env);
        Ok(receipt)
    }
    pub fn expire(env: Env) -> Result<(), Error> {
        let mut s = load(&env).ok_or(Error::WrongPhase)?;
        if s.terminal != Terminal::Open || current(&s, env.ledger().timestamp()) != Phase::Expired {
            return Err(Error::WrongPhase);
        }
        s.terminal = Terminal::Expired;
        store(&env, &s);
        Expired {}.publish(&env);
        Ok(())
    }
    pub fn snapshot(env: Env) -> Result<State, Error> {
        load(&env).ok_or(Error::WrongPhase)
    }
    pub fn phase(env: Env) -> Phase {
        load(&env).map_or(Phase::Empty, |s| current(&s, env.ledger().timestamp()))
    }
}
#[cfg(test)]
extern crate std;
#[cfg(test)]
mod meter;
#[cfg(test)]
mod properties;
#[cfg(test)]
mod test;
