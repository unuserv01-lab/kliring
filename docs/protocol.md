# Protocol and verification notes

## Model

A row u → v of amount a means u owes v exactly a DEMO. Row order is part of the agreement. The displayed labels A through H refer to member indices 0 through 7. The book commits to all endpoints, amounts, the ordered member addresses, the unit and three deadlines in ledger **seconds**. Members grant separately after registration and authorize their own cap. A cap limits that member's total outgoing reduction across the whole winning plan. The cap is never a token allowance.

- One instance stores Registrar and State. No public setter, upgrade path, reset, withdrawal, callback or arbitrary external call exists. Regular Soroban host authorization applies.
- 3–8 distinct members and 3–15 unique directed edges. No self-loops. One immutable unit symbol DEMO. Balances and caps are i128, initially in [1, 10^12]. Remaining amounts may be zero.
- Book contains members, edges, unit, grant_end, bid_end, apply_end. Each Edge contains from, to, amount. State also contains book_hash, consents, remaining, best and terminal. Each Mandate contains cap, used, status. Status is Missing, Active, Revoked or Consumed.
- Bid contains solver, ordered cycles, score and id. Each Cycle contains vertices and delta. The last vertex connects back to the first implicitly. Repeating the first vertex at the end is invalid.
- State.best is a Vec containing zero or one Bid. The SDK 30.0.0 testutils conversion for Option of this contract-defined type failed to compile. The replacement uses a single bounded slot. A greater offer replaces the entire vector. This changes the snapshot encoding. In JS, use best[0] after checking length. Terminal is Open, Cancelled, Expired or Applied.

## Calls

| Invocation | Required authorization | Effect |
| --- | --- | --- |
| __constructor(registrar) | Deployment constructor arguments | Saves registrar |
| register_book(book) → BytesN<32> | Registrar | Checks and freezes the only book |
| grant(index, expected_book, cap) | Indexed member | Creates one Active grant before grant_end |
| revoke(index, expected_book) | Active member | Cancels the round immediately while still open |
| offer(solver, expected_book, cycles) → i128 | Solver | Verifies, stores a strictly better bid, returns computed score |
| apply_cycle(expected_book, expected_bid) → Receipt | Permissionless caller pays network fee | Checks the winning ID, verifies again and commits once |
| expire() | Permissionless | Records an already effective expiration |
| snapshot() → State | Public read | Fails with WrongPhase before registration |
| phase() → Phase | Public read | Includes time-dependent expiration without any keeper |

All writes are top-level invocations. For the Testnet runner the transaction source is the actor. The Rust host enforces require_auth. The client refuses an unexpected non-source authorization. In the normal round the register, grants and offers precede the single application transaction.

## Clock and priority

Registration requires now < grant_end < bid_end < apply_end. Use ledger timestamps throughout. Empty denotes an unregistered instance. Stored terminal states take priority over time.

1. Missing mandates yield Collecting before grant_end and Expired at or after it.
2. All mandates Active immediately opens Bidding until bid_end, including before grant_end.
3. At bid_end the highest valid bid becomes Executable until apply_end exclusively. No bid at that boundary means Expired. A tie or lower offer returns NotImproved and leaves the earlier winner unchanged.
4. An Active owner may revoke in Collecting, Bidding or Executable. Once cancelled, the retained bid is historical. A transaction included earlier in a ledger takes precedence.
5. Applying consumes every grant, including a member with zero usage. A later application returns AlreadyApplied. A stopped or expired round never opens again. Expiration is enforced when reading phase or attempting a write even without expire().

## Encoding

The contract hashes the exact XDR ScVal serialization of a tuple using the SDK SHA-256 primitive.

```text
book_hash = SHA256(XDR((Symbol("KLIRING_V1"), network_id, current_contract_address, Book)))
bid_id    = SHA256(XDR((Symbol("KLIRING_BID_V1"), book_hash, solver, Vec<Cycle>)))
```

The network ID is the SHA-256 digest of the network passphrase. Structs encode as symbol-keyed maps sorted by field name. Indices use u32, deadlines u64, amounts i128 and addresses ScAddress. Hashes are 32-byte values. JSON uses hex digests and decimal monetary strings. The local Wasm test exports an XDR tuple including its **local** instance address and snapshots to check the JS codec against Rust. No saved local identifier is proof of a Testnet deployment.

## Shared kernel

The contract builds a fixed 8 × 8 ordered edge index and a local array of up to 15 original balances. It requires the open book to still have its original balances and zero usage. On every submitted plan it checks 1–3 cycles of 3–5 distinct in-range vertices, a positive delta, all directed edges including closure, enough remaining amount and each member's aggregate cap. Edges may be shared across cycles. Each subsequent cycle spends only what remains in the local copy.

For one cycle of length k and delta d, each participant loses exactly d of incoming claims and d of outgoing obligations. Therefore net[i] = incoming[i] − outgoing[i] is unchanged. The gross falls by k × d. Composition preserves every individual net. The implementation recomputes both net vectors and checks

```text
score = Σ(k × d) = gross_before − gross_after = Σ used[i]
```

All amount arithmetic is checked. Offer discards the scratch balances. Apply repeats the same computation on stored best, checks its ID and score and writes only after validation. Errors abort the invocation. Time and local memory for the kernel are bounded by O(n² + m + Σk). Registration additionally checks distinct addresses.

## Off-chain search

DFS starts at the smallest vertex of a directed cycle. It rejects vertex repeats, limits paths to five and emits a closing edge only from length three onward. The reverse orientation can be a different directed cycle. The matrix bounds enumeration by O(n^5) candidate paths for these lengths, with an additional O(n) adjacency scan per shorter path. Maximum feasible delta is the minimum of all affected edge balances and remaining source caps.

Greedy sorts by largest delta, shortest length, then lexicographic vertex sequence. Lookahead starts with the greedy incumbent and explores every feasible maximum-delta prefix up to depth three, breaking ties by lexicographic order of cycle sequences. C cycles yield O(C³) candidate work for fixed bounds. There is a hard stop at 10,000 visited prefixes including the empty root or 1,000,000 evaluations including the greedy baseline. The stats object records truncation. This search can miss a solution that needs smaller deltas.

## Fixture and residual settlement

- Greedy takes A–E–D–B × 40 and A–C–H × 20. Gross becomes 280.
- Lookahead takes A–C–H–E–G × 20, A–E–D–C–B × 40 and A–F–D–B–H × 30. Gross becomes 50. The 450 score meets the sum of the eight caps.
- Net A–H is [+15, 0, 0, +5, 0, −15, −10, +5]. The test oracle is in fixtures/oracle.json. Neither solver imports it.
- The independent auditor starts a hypothetical cash account for F with 15 and G with 10. It pays the remaining rows in a feasible order.

| Step | Residual row (zero-based) | Payment | Balance effect |
| --- | ---: | --- | --- |
| 1 | 6 | F → D 15 | D can pay B |
| 2 | 7 | D → B 10 | D keeps 5 |
| 3 | 8 | B → H 10 | B returns to zero |
| 4 | 9 | H → A 5 | H keeps 5 |
| 5 | 14 | G → A 10 | A holds 15 |

All simulated outstanding rows end at zero and closing cash minus opening cash equals each original net. This witness uses 25 hypothetical starting units, recirculated across 50 of residual payments. It is an offline check only. The actual contract still records the five residual rows. A failure of this greedy payment ordering on another book would not prove settlement impossible.

## Events and errors

Event topic names are BookRegistered, Granted, Revoked, BestChanged, Applied and Expired. Payloads are small and omit the complete book. Reconstruct the round using the ordered transactions and snapshots.

| Code | Error | Code | Error |
| ---: | --- | ---: | --- |
| 1 | AlreadyRegistered | 13 | MissingEdge |
| 2 | WrongBook | 14 | BadAmount |
| 3 | BadGraph | 15 | InsufficientEdge |
| 4 | BadIndex | 16 | CapExceeded |
| 5 | WrongPhase | 17 | NotImproved |
| 6 | DuplicateGrant | 18 | NoBid |
| 7 | IncompleteConsent | 19 | StaleBid |
| 8 | Revoked | 20 | NetChanged |
| 9 | Expired | 21 | ScoreMismatch |
| 10 | BadCycleCount | 22 | Overflow |
| 11 | BadCycleLength | 23 | AlreadyApplied |
| 12 | RepeatedVertex | | |

Authorization failures are host errors. The live negative probes are simulations with the specific expected domain code. A timeout or an arbitrary rejection is insufficient.
