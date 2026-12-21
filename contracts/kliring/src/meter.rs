use super::*;
use crate::test::{fixture, plan, CAPS, RESIDUE};
use soroban_sdk::testutils::{Address as _, Ledger};
fn record(e: &Env, op: &str) {
    let m = e.cost_estimate().resources();
    std::println!("METER {{\"op\":\"{}\",\"instructions\":{},\"memory\":{},\"diskEntries\":{},\"memoryEntries\":{},\"writes\":{},\"diskBytes\":{},\"writeBytes\":{},\"events\":{}}}",op,m.instructions,m.mem_bytes,m.disk_read_entries,m.memory_read_entries,m.write_entries,m.disk_read_bytes,m.write_bytes,m.contract_events_size_bytes)
}
#[test]
#[ignore = "build release Wasm with Stellar CLI first"]
fn wasm() {
    let wasm = std::fs::read("../../target/wasm32v1-none/release/kliring.wasm")
        .expect("stellar contract build");
    let e = Env::default();
    e.ledger().set_network_id([
        206, 224, 48, 45, 89, 132, 77, 50, 189, 202, 145, 92, 130, 3, 221, 68, 179, 63, 187, 126,
        220, 25, 5, 30, 163, 122, 190, 223, 40, 236, 212, 114,
    ]);
    e.mock_all_auths();
    let b = fixture(&e);
    let id = e.register(wasm.as_slice(), (&b.members.get(0).unwrap(),));
    let c = KliringClient::new(&e, &id);
    let h = c.register_book(&b);
    record(&e, "register");
    for (i, k) in CAPS.iter().enumerate() {
        c.grant(&(i as u32), &h, k)
    }
    record(&e, "grant7");
    for fast in [true, false] {
        let who = Address::generate(&e);
        if fast {
            let mut key = std::string::String::new();
            use core::fmt::Write;
            for b in who.clone().to_xdr(&e).iter() {
                write!(&mut key, "{b:02x}").unwrap();
            }
            std::println!("FIRST {key}");
        }
        let score = c.offer(&who, &h, &plan(&e, fast));
        record(&e, if fast { "greedy" } else { "lookahead" });
        assert_eq!(score, if fast { 220 } else { 450 });
    }
    let before = c.snapshot();
    let bid = before.best.get(0).unwrap();
    e.ledger().set_timestamp(200);
    e.set_auths(&[]);
    let receipt = c.apply_cycle(&h, &bid.id);
    record(&e, "apply");
    // Cross-language probe for the JS runner, using actual contract-returned XDR.
    let wire = (id, before, c.snapshot(), receipt.clone()).to_xdr(&e);
    let mut line = std::string::String::new();
    use core::fmt::Write;
    for byte in wire.iter() {
        write!(&mut line, "{byte:02x}").unwrap();
    }
    std::println!("WIRE {line}");
    assert_eq!((receipt.score, receipt.gross_after), (450, 50));
    assert_eq!(c.snapshot().remaining, Vec::from_slice(&e, &RESIDUE));
    assert_eq!(
        c.try_apply_cycle(&h, &bid.id),
        Err(Ok(Error::AlreadyApplied))
    );
}
