// Storage-free and shared by offer and apply. Never accept an off-chain score.
use crate::types::*;
use soroban_sdk::{symbol_short, Vec};
type R<T> = Result<T, Error>;
fn add(a: i128, b: i128) -> R<i128> {
    a.checked_add(b).ok_or(Error::Overflow)
}
fn sub(a: i128, b: i128) -> R<i128> {
    a.checked_sub(b).ok_or(Error::Overflow)
}
pub fn amount(n: i128) -> R<()> {
    if !(1..=LIMIT).contains(&n) {
        return Err(Error::BadAmount);
    }
    Ok(())
}
pub fn validate(book: &Book, now: u64) -> R<()> {
    let n = book.members.len();
    if !(3..=8).contains(&n)
        || !(3..=15).contains(&book.edges.len())
        || book.unit != symbol_short!("DEMO")
    {
        return Err(Error::BadGraph);
    }
    if !(now < book.grant_end && book.grant_end < book.bid_end && book.bid_end < book.apply_end) {
        return Err(Error::WrongPhase);
    }
    for (i, a) in book.members.iter().enumerate() {
        for j in 0..i as u32 {
            if book.members.get(j) == Some(a.clone()) {
                return Err(Error::BadGraph);
            }
        }
    }
    let mut seen = [false; 64];
    for e in book.edges.iter() {
        if e.from >= n || e.to >= n || e.from == e.to {
            return Err(Error::BadGraph);
        }
        let k = (e.from * 8 + e.to) as usize;
        if seen[k] {
            return Err(Error::BadGraph);
        }
        seen[k] = true;
        amount(e.amount)?;
    }
    Ok(())
}
pub struct Eval {
    pub remaining: Vec<i128>,
    pub used: [i128; 8],
    pub score: i128,
    pub gross_after: i128,
}
pub fn evaluate(s: &State, cycles: &Vec<Cycle>) -> R<Eval> {
    if !(1..=3).contains(&cycles.len()) {
        return Err(Error::BadCycleCount);
    }
    let n = s.book.members.len() as usize;
    let m = s.book.edges.len() as usize;
    if n > 8 || m > 15 || n != s.consents.len() as usize || m != s.remaining.len() as usize {
        return Err(Error::BadGraph);
    }
    let mut caps = [0i128; 8];
    let mut used = [0i128; 8];
    for (i, c) in s.consents.iter().enumerate() {
        if c.status != Consent::Active || c.used != 0 {
            return Err(Error::IncompleteConsent);
        }
        amount(c.cap)?;
        caps[i] = c.cap;
    }
    let mut remaining = [0i128; 15];
    let mut slot = [u8::MAX; 64];
    let mut ends = [(0usize, 0usize); 15];
    let mut before = [0i128; 8];
    let mut gross = 0i128;
    for (i, e) in s.book.edges.iter().enumerate() {
        let (a, b) = (e.from as usize, e.to as usize);
        if a >= n || b >= n || s.remaining.get(i as u32) != Some(e.amount) {
            return Err(Error::BadGraph);
        }
        slot[a * 8 + b] = i as u8;
        ends[i] = (a, b);
        remaining[i] = e.amount;
        gross = add(gross, e.amount)?;
        before[a] = sub(before[a], e.amount)?;
        before[b] = add(before[b], e.amount)?;
    }
    let mut score = 0i128;
    for c in cycles.iter() {
        let len = c.vertices.len() as usize;
        if !(3..=5).contains(&len) {
            return Err(Error::BadCycleLength);
        }
        amount(c.delta)?;
        let mut seen = [false; 8];
        let mut vertices = [0usize; 5];
        for (j, v) in c.vertices.iter().enumerate() {
            let k = v as usize;
            if k >= n {
                return Err(Error::BadIndex);
            }
            if seen[k] {
                return Err(Error::RepeatedVertex);
            }
            seen[k] = true;
            vertices[j] = k;
        }
        for j in 0..len {
            let a = vertices[j];
            let b = vertices[(j + 1) % len];
            let i = slot[a * 8 + b] as usize;
            if i >= m {
                return Err(Error::MissingEdge);
            }
            if remaining[i] < c.delta {
                return Err(Error::InsufficientEdge);
            }
            used[a] = add(used[a], c.delta)?;
            if used[a] > caps[a] {
                return Err(Error::CapExceeded);
            }
            remaining[i] = sub(remaining[i], c.delta)?;
        }
        score = add(
            score,
            c.delta.checked_mul(len as i128).ok_or(Error::Overflow)?,
        )?;
    }
    let mut after = [0i128; 8];
    let mut gross_after = 0i128;
    for i in 0..m {
        let (a, b) = ends[i];
        let v = remaining[i];
        gross_after = add(gross_after, v)?;
        after[a] = sub(after[a], v)?;
        after[b] = add(after[b], v)?;
    }
    if before != after {
        return Err(Error::NetChanged);
    }
    let consumed = used.iter().try_fold(0, |a, &b| add(a, b))?;
    if score != sub(gross, gross_after)? || score != consumed {
        return Err(Error::ScoreMismatch);
    }
    Ok(Eval {
        remaining: Vec::from_slice(cycles.env(), &remaining[..m]),
        used,
        score,
        gross_after,
    })
}
