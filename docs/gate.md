# Proof gate and release runbook

Internal first proof deadline is **22 December 2026 at 23:59 WIB** (16:59 UTC). This replaces the earlier working schedule. Target submission is the evening of 28 December WIB. Recheck the external deadline directly with DoraHacks. The software does not submit an entry.

## 1. Rules and tools

- [ ] Inspect [Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail), [Rules](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules) and the submission form while signed in as the actual entrant if required. Confirm dates and timezone, new work window, registration, eligibility, team and AI rules, permitted license and links required by the form. Record the review date and any changes. The [Rise In listing](https://www.risein.com/programs/stellar-hacks-full-orbit) corroborates an open theme and December 14–29, but is not the submission form.
- [ ] Pin Node 22.12.0, Rust 1.95.0, wasm32v1-none, Stellar CLI 30.1.0, soroban-sdk 30.0.0, JS SDK 17.4.0. Use the root README commands. The Linux bootstrap verifies the GitHub release tarball. Run outside a project containing unrelated .env files. No key inputs are needed.
- [ ] Run `npm run gate` then `npm run audit -- --local`. Check both Cargo.lock files and package-lock.json into the public repo. A rerun rebuilds the Wasm. The prebuilt binaries inside a distributed pack are conveniences only.
- [ ] On the manual workflow, tick the reviewed box only if reviewed. On Linux set RULES_REVIEWED=yes for that invocation. This is a human attestation, never a scraper. Technical success with no attestation yields HOLD_RULES.

## 2. Local acceptance

The generated Rust check seeds 20261221. For 1,024 books it starts with a residual matrix, adds random cycle flows, constructs original edges and compares every returned edge, usage, score, total and independently calculated member net. Every case also mutates an amount, vertex list, index or cap for 1,024 deterministic rejections. Separate ABI tests check missing auth, duplicate consent, edge exhaustion, invalid graphs, phase boundaries, binding to the contract, cancel, tie, no-bid expiry, early application, stale winner and replay.

The ignored Wasm test runs the built release module. CLI build must precede it. It uses test host authorization for setup, disables mocked authorization before public application and checks residual and replay. It emits METER rows and local XDR. The JS gate reads those XDR bytes and re-hashes the Testnet-domain fixture inside a local environment. Values in evidence/local/round.json are laboratory data. Never use these addresses as a deployed ID.

## 3. Live acceptance

Run `npm run live` only on a trusted host with outbound HTTPS. Use one runner at a time. The code intentionally fixes the passphrase and endpoint. The on-chain registrar is the first funded member. There is no admin key file. The ten throwaway keypairs live in RAM until process exit.

- [ ] Protocol 30 and Testnet passphrase confirmed. The script fetches config keys via getLedgerEntries at the start and after application. Independently inspect `stellar network settings --network testnet --output json-formatted` if the runner reports missing limits.
- [ ] Check the three hello transactions. This is a separate Wasm canary built by CLI, uploaded, deployed and invoked via the JS SDK using a Friendbot-funded account.
- [ ] Check the new KLIRING deployment, immutable book hash and eight separate grant transactions. The default windows use ledger time +240, +330, +570 seconds from preparation after funding and deployment.
- [ ] Check the two successful solver offers in order. Inspect stored bid IDs, score 220 then 450, exact same remaining balances and usage before application.
- [ ] At bid_end the first ID must fail in simulation with StaleBid (19). One single-operation application with the stored winning ID must reach SUCCESS. Replay must fail in simulation with AlreadyApplied (23), leaving the post-state unchanged. A transport error, stale account sequence or timeout proves neither rejection.
- [ ] Audit the five residual rows, 450 = total used = original gross minus residual gross, 8/8 unchanged and offline residual payments. The receipt must match the winning solver and bid.
- [ ] Read resources.json. Every dimension in all five benchmark rows must have at least 30% remaining. The script compares exact integers as 10 × used ≤ 7 × limit. Missing measurements or changed network limits must be investigated. The Wasm memory reading is a local model, not a reported validator peak. If the gate owner requires observed validator memory, keep that item open until separately measured.
- [ ] Run `npm run audit` and check manifest.gate. Inspect transaction links against the Testnet explorer. A local gate, an archive check or a displayed replay alone cannot establish Testnet inclusion.

## Resource accounting

| Metric | Evidence |
| --- | --- |
| Instructions | Larger of the simulation declaration and the local Wasm model |
| Memory | Local Wasm invocation estimate against current Testnet setting |
| Footprint | Larger of local entry counts and XDR readOnly plus readWrite |
| Disk entries | Conservative upper bound using the complete declared footprint and local disk count |
| Disk bytes, write bytes and write count | Larger of resource declaration or footprint write count and the respective local meter |
| Envelope | Byte length of final signed envelope |
| Events and return | Serialized contract events plus result ScVal, compared to local event bytes |
| Data key | Largest serialized contract-data ledger key in the footprint |
| Entry | Largest created or updated contract data LedgerEntry in operation metadata |
| Code | Bytes of the uploaded module, with returned hash verified |

Rows cover registration, last grant, both offers and application. Settings are loaded from the network, not from the published table. A live report combines actual XDR, declarations, conservative bounds and a local model. It cannot establish spare capacity of a whole ledger. Sources include [network limits](https://developers.stellar.org/docs/networks/resource-limits-fees), [Soroban test cost estimator](https://docs.rs/soroban-sdk/30.0.0/soroban_sdk/testutils/cost_estimate/struct.CostEstimate.html) and [Stellar RPC](https://developers.stellar.org/docs/data/apis/rpc).

## Evidence inventory

| File under evidence/live | Purpose |
| --- | --- |
| manifest.json | Toolchain, Testnet, IDs, application hash, operator flag, completion state |
| settings.json | Initial ledger config and raw XDR |
| transactions.json | Ordered public envelopes, results, metadata, ledger numbers and byte measurements |
| initial.json, before.json, after.json | Eight grants, winning offer and committed state |
| bids.json, receipt.json | Candidate plans, search stats, scores and selected receipt |
| negative.json | Exact simulation errors for stale ID and replay |
| resources.json | Final config, local model, five headroom tables and technical result |
| audit.json | Independent raw-edge conservation and residual witness |

A second live run moves the previous live directory under evidence/archive-*. A network failure can leave an incomplete directory. The runner prints each submitted hash so an unresolved transaction can be looked up. Never blindly resubmit an uncertain application. Fetch its status first. Testnet resets, RPC retention, account or instance expiry, protocol changes, stalled ledgers, temporary Friendbot quotas, public network congestion and RPC parsing changes can block a fresh proof. If a provider omits metadata the gate should remain on hold. No production data is used.

## Stop or submit

At the internal cutoff, require all five proof categories. If any remains unresolved, save the logs, keep the failed gate visible and follow the agreed MENDUA fallback. Do not split application, fake a signature, alter caps, substitute mock results for missing Testnet transactions or silently drop an expensive constraint.

Before the 28 December target, publish the reviewed source and MIT license, reproduce a clean install, add the real public Testnet contract ID and successful application link, include an English README and accessible demo video, show the 220/450 contrast and residual obligations, explain external settlement and AI assistance accurately, and check every link in a private browser. Check eligibility and the exact current submission requirements again. A GitHub Actions artifact is for the team, not a substitute for a public proof link.
