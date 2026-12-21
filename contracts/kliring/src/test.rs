use super::*;
use soroban_sdk::{
    symbol_short,
    testutils::{Address as _, Ledger},
    vec,
};
pub const CAPS: [i128; 8] = [90, 70, 60, 70, 60, 30, 20, 50];
pub const RESIDUE: [i128; 15] = [0, 0, 0, 0, 0, 0, 15, 10, 10, 5, 0, 0, 0, 0, 10];
pub fn fixture(e: &Env) -> Book {
    let mut members = Vec::new(e);
    for _ in 0..8 {
        members.push_back(Address::generate(e))
    }
    let mut edges = Vec::new(e);
    for (from, to, amount) in [
        (0, 4, 40),
        (4, 3, 40),
        (3, 2, 40),
        (2, 1, 40),
        (1, 0, 40),
        (0, 5, 30),
        (5, 3, 45),
        (3, 1, 40),
        (1, 7, 40),
        (7, 0, 35),
        (0, 2, 20),
        (2, 7, 20),
        (7, 4, 20),
        (4, 6, 20),
        (6, 0, 30),
    ] {
        edges.push_back(Edge { from, to, amount });
    }
    Book {
        members,
        edges,
        unit: symbol_short!("DEMO"),
        grant_end: 100,
        bid_end: 200,
        apply_end: 300,
    }
}
pub fn plan(e: &Env, fast: bool) -> Vec<Cycle> {
    let c = |v: &[u32], d| Cycle {
        vertices: Vec::from_slice(e, v),
        delta: d,
    };
    if fast {
        vec![e, c(&[0, 4, 3, 1], 40), c(&[0, 2, 7], 20)]
    } else {
        vec![
            e,
            c(&[0, 2, 7, 4, 6], 20),
            c(&[0, 4, 3, 2, 1], 40),
            c(&[0, 5, 3, 1, 7], 30),
        ]
    }
}
fn setup(e: &Env, count: usize) -> (KliringClient<'_>, BytesN<32>) {
    e.mock_all_auths();
    let b = fixture(e);
    let id = e.register(Kliring, (&b.members.get(0).unwrap(),));
    let c = KliringClient::new(e, &id);
    assert_eq!(c.phase(), Phase::Empty);
    let h = c.register_book(&b);
    for (i, k) in CAPS[..count].iter().enumerate() {
        c.grant(&(i as u32), &h, k)
    }
    (c, h)
}
#[test]
fn contest_and_replay() {
    let e = Env::default();
    let (c, h) = setup(&e, 8);
    let a = Address::generate(&e);
    let b = Address::generate(&e);
    let before = c.snapshot();
    assert_eq!(c.phase(), Phase::Bidding);
    assert_eq!(c.try_apply_cycle(&h, &h), Err(Ok(Error::NoBid)));
    assert_eq!(c.offer(&a, &h, &plan(&e, true)), 220);
    let first = c.snapshot().best.get(0).unwrap();
    assert_eq!(
        c.try_offer(&b, &h, &plan(&e, true)),
        Err(Ok(Error::NotImproved))
    );
    assert_eq!(c.snapshot().best.get(0).unwrap(), first);
    assert_eq!(c.offer(&b, &h, &plan(&e, false)), 450);
    let pre = c.snapshot();
    assert_eq!(pre.best.len(), 1);
    assert_eq!(before.remaining, pre.remaining);
    assert_eq!(before.consents, pre.consents);
    assert_eq!(
        c.try_offer(&a, &h, &plan(&e, true)),
        Err(Ok(Error::NotImproved))
    );
    let bid = pre.best.get(0).unwrap().id;
    assert_eq!(c.try_apply_cycle(&h, &bid), Err(Ok(Error::WrongPhase)));
    e.ledger().set_timestamp(200);
    assert_eq!(c.phase(), Phase::Executable);
    assert_eq!(
        c.try_offer(&b, &h, &plan(&e, false)),
        Err(Ok(Error::WrongPhase))
    );
    assert_eq!(c.try_apply_cycle(&h, &first.id), Err(Ok(Error::StaleBid)));
    assert_eq!(c.snapshot(), pre);
    e.set_auths(&[]);
    let r = c.apply_cycle(&h, &bid);
    assert_eq!((r.score, r.gross_after, r.winner), (450, 50, b));
    let post = c.snapshot();
    assert_eq!(post.remaining, Vec::from_slice(&e, &RESIDUE));
    for (i, m) in post.consents.iter().enumerate() {
        assert_eq!((m.status, m.used), (Consent::Consumed, CAPS[i]))
    }
    e.ledger().set_timestamp(301);
    assert_eq!(c.phase(), Phase::Applied);
    assert_eq!(c.try_apply_cycle(&h, &bid), Err(Ok(Error::AlreadyApplied)));
    assert_eq!(c.try_revoke(&0, &h), Err(Ok(Error::AlreadyApplied)));
    assert_eq!(c.snapshot(), post);
}
#[test]
fn auth_and_missing_consent() {
    let e = Env::default();
    let b = fixture(&e);
    let reg = b.members.get(0).unwrap();
    let id = e.register(Kliring, (&reg,));
    let c = KliringClient::new(&e, &id);
    assert!(c.try_register_book(&b).is_err());
    e.mock_all_auths();
    let h = c.register_book(&b);
    assert_eq!(e.auths()[0].0, reg);
    assert_eq!(c.try_register_book(&b), Err(Ok(Error::AlreadyRegistered)));
    e.set_auths(&[]);
    assert!(c.try_grant(&1, &h, &70).is_err());
    e.mock_all_auths();
    assert_eq!(c.try_grant(&8, &h, &1), Err(Ok(Error::BadIndex)));
    assert_eq!(c.try_grant(&0, &h, &0), Err(Ok(Error::BadAmount)));
    assert_eq!(c.try_grant(&1, &h, &(LIMIT + 1)), Err(Ok(Error::BadAmount)));
    c.grant(&1, &h, &70);
    assert_eq!(e.auths()[0].0, b.members.get(1).unwrap());
    assert_eq!(c.try_grant(&1, &h, &70), Err(Ok(Error::DuplicateGrant)));
    assert_eq!(c.try_revoke(&0, &h), Err(Ok(Error::IncompleteConsent)));
    assert_eq!(
        c.try_offer(&reg, &h, &plan(&e, true)),
        Err(Ok(Error::IncompleteConsent))
    );
    e.set_auths(&[]);
    assert!(c.try_revoke(&1, &h).is_err());
    assert_eq!(c.phase(), Phase::Collecting);
    e.ledger().set_timestamp(100);
    assert_eq!(c.try_grant(&0, &h, &10), Err(Ok(Error::Expired)));
    c.expire();
    assert_eq!(c.snapshot().terminal, Terminal::Expired);
}
#[test]
fn cancel_at_execution_and_bind_instance() {
    let e = Env::default();
    let (c, h) = setup(&e, 8);
    let other = e.register(Kliring, (&Address::generate(&e),));
    let h2 = KliringClient::new(&e, &other).register_book(&c.snapshot().book);
    assert_ne!(h, h2);
    assert_eq!(c.try_revoke(&2, &h2), Err(Ok(Error::WrongBook)));
    let a = Address::generate(&e);
    e.set_auths(&[]);
    assert!(c.try_offer(&a, &h, &plan(&e, false)).is_err());
    e.mock_all_auths();
    c.offer(&a, &h, &plan(&e, false));
    assert_eq!(e.auths()[0].0, a);
    let b = c.snapshot().best.get(0).unwrap();
    e.ledger().set_timestamp(299);
    c.revoke(&4, &h);
    assert_eq!(c.phase(), Phase::Cancelled);
    assert_eq!(c.try_apply_cycle(&h, &b.id), Err(Ok(Error::Revoked)));
    assert_eq!(
        c.snapshot().consents.get(4).unwrap().status,
        Consent::Revoked
    );
}
#[test]
fn exclusive_deadlines() {
    for has_bid in [true, false] {
        let e = Env::default();
        let (c, h) = setup(&e, 8);
        e.ledger().set_timestamp(199);
        assert_eq!(c.try_expire(), Err(Ok(Error::WrongPhase)));
        if has_bid {
            c.offer(&Address::generate(&e), &h, &plan(&e, true));
        }
        e.ledger().set_timestamp(if has_bid { 300 } else { 200 });
        assert_eq!(c.phase(), Phase::Expired);
        assert_eq!(c.try_apply_cycle(&h, &h), Err(Ok(Error::Expired)));
        c.expire();
        assert_eq!(c.try_expire(), Err(Ok(Error::WrongPhase)));
    }
}
#[test]
fn graph_and_limits() {
    let e = Env::default();
    let base = fixture(&e);
    for i in 0..7 {
        let mut b = base.clone();
        match i {
            0 => b.members.set(0, b.members.get(1).unwrap()),
            1 => b.edges.set(1, b.edges.get(0).unwrap()),
            2 => b.edges.push_back(Edge {
                from: 0,
                to: 1,
                amount: 1,
            }),
            3 => b.edges.set(
                0,
                Edge {
                    from: 0,
                    to: 0,
                    amount: 1,
                },
            ),
            4 => b.edges.set(
                0,
                Edge {
                    from: 0,
                    to: 9,
                    amount: 1,
                },
            ),
            5 => b.unit = symbol_short!("USD"),
            _ => b.members.push_back(Address::generate(&e)),
        };
        assert_eq!(kernel::validate(&b, 0), Err(Error::BadGraph))
    }
    let mut b = base.clone();
    b.bid_end = b.grant_end;
    assert_eq!(kernel::validate(&b, 0), Err(Error::WrongPhase));
    let mut b = base;
    for v in [0, -1, LIMIT + 1, i128::MAX] {
        b.edges.set(
            0,
            Edge {
                from: 0,
                to: 4,
                amount: v,
            },
        );
        assert_eq!(kernel::validate(&b, 0), Err(Error::BadAmount))
    }
    assert!(kernel::amount(LIMIT).is_ok());
}
#[test]
fn invalid_plans_cannot_write() {
    let e = Env::default();
    let (c, h) = setup(&e, 8);
    let s = c.snapshot();
    let a = Address::generate(&e);
    let check = |p: Vec<Cycle>, err| {
        assert_eq!(c.try_offer(&a, &h, &p), Err(Ok(err)));
        assert_eq!(s, c.snapshot())
    };
    let one = |v: &[u32], delta| Cycle {
        vertices: Vec::from_slice(&e, v),
        delta,
    };
    check(vec![&e], Error::BadCycleCount);
    let q = one(&[0, 2, 7], 1);
    check(
        vec![&e, q.clone(), q.clone(), q.clone(), q],
        Error::BadCycleCount,
    );
    check(vec![&e, one(&[0, 1], 1)], Error::BadCycleLength);
    check(vec![&e, one(&[0, 1, 2, 3, 4, 5], 1)], Error::BadCycleLength);
    check(
        vec![&e, one(&[0, 4, 3, 2, 1], 40), one(&[0, 4, 3, 2, 1], 1)],
        Error::InsufficientEdge,
    );
    check(vec![&e, one(&[0, 4, 3, 0], 1)], Error::RepeatedVertex);
    check(vec![&e, one(&[0, 4, 3], 1)], Error::MissingEdge);
    check(vec![&e, one(&[0, 4, 8], 1)], Error::BadIndex);
    check(vec![&e, one(&[0, 2, 7], 0)], Error::BadAmount);
    check(vec![&e, one(&[0, 2, 7], -1)], Error::BadAmount);
}
