use soroban_sdk::{contracterror, contractevent, contracttype, Address, BytesN, Symbol, Vec};

pub const LIMIT: i128 = 1_000_000_000_000;
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Edge {
    pub from: u32,
    pub to: u32,
    pub amount: i128,
}
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Book {
    pub members: Vec<Address>,
    pub edges: Vec<Edge>,
    pub unit: Symbol,
    pub grant_end: u64,
    pub bid_end: u64,
    pub apply_end: u64,
}
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Consent {
    Missing,
    Active,
    Revoked,
    Consumed,
}
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Mandate {
    pub cap: i128,
    pub used: i128,
    pub status: Consent,
}
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Cycle {
    pub vertices: Vec<u32>,
    pub delta: i128,
}
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Bid {
    pub solver: Address,
    pub cycles: Vec<Cycle>,
    pub score: i128,
    pub id: BytesN<32>,
}
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Receipt {
    pub winner: Address,
    pub bid_id: BytesN<32>,
    pub score: i128,
    pub gross_after: i128,
}
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Terminal {
    Open,
    Cancelled,
    Expired,
    Applied,
}
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Phase {
    Empty,
    Collecting,
    Bidding,
    Executable,
    Cancelled,
    Expired,
    Applied,
}
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct State {
    pub book: Book,
    pub book_hash: BytesN<32>,
    pub consents: Vec<Mandate>,
    pub remaining: Vec<i128>,
    // A bounded slot (zero or one bid) for SDK testutils XDR compatibility.
    pub best: Vec<Bid>,
    pub terminal: Terminal,
}
#[contracttype]
pub enum Key {
    Registrar,
    State,
}
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    AlreadyRegistered = 1,
    WrongBook = 2,
    BadGraph = 3,
    BadIndex = 4,
    WrongPhase = 5,
    DuplicateGrant = 6,
    IncompleteConsent = 7,
    Revoked = 8,
    Expired = 9,
    BadCycleCount = 10,
    BadCycleLength = 11,
    RepeatedVertex = 12,
    MissingEdge = 13,
    BadAmount = 14,
    InsufficientEdge = 15,
    CapExceeded = 16,
    NotImproved = 17,
    NoBid = 18,
    StaleBid = 19,
    NetChanged = 20,
    ScoreMismatch = 21,
    Overflow = 22,
    AlreadyApplied = 23,
}
#[contractevent(topics=["BookRegistered"])]
pub struct BookRegistered {
    pub hash: BytesN<32>,
    pub n: u32,
    pub m: u32,
}
#[contractevent(topics=["Granted"])]
pub struct Granted {
    pub index: u32,
    pub cap: i128,
}
#[contractevent(topics=["Revoked"])]
pub struct Revoked {
    pub index: u32,
}
#[contractevent(topics=["BestChanged"])]
pub struct BestChanged {
    pub solver: Address,
    pub bid_id: BytesN<32>,
    pub score: i128,
}
#[contractevent(topics=["Applied"])]
pub struct Applied {
    pub bid_id: BytesN<32>,
    pub score: i128,
    pub gross_after: i128,
}
#[contractevent(topics=["Expired"])]
pub struct Expired {}
