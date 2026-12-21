# KLIRING

**Don't trust the solver. Verify the reduction.**

Rival solvers for cashless cycle clearing on Soroban. A synthetic supplier network has 500 DEMO of gross obligations. Everyone may have to find cash to pay a claim before their own customer pays. When a closed chain can be reduced by the same amount on every leg, that part of the gross obligation does not need principal transfers.

Eight businesses sign a frozen book and individual caps. Two independent strategies compete. The contract checks each bid from the same starting balances, retains only an improvement and re-evaluates the winner before one atomic commit. Any account can trigger execution during the application window. Only accounts authorizing their own grants can participate.

| Synthetic round | Cycles | Reduction | Remaining |
| --- | ---: | ---: | ---: |
| Greedy | 2 | 220 | 280 |
| Lookahead | 3 | 450 | 50 |

The winning plan removes 90% of this fixture's gross, preserves 8/8 net positions and moves zero principal. The five remaining obligations are still owed. No token, fiat or enforceable real-world debt is represented. Testnet account creation and network fees are separate. This demo uses one operator and ten transient Testnet keypairs to represent eight companies and two solvers. A is also registrar and execution fee payer.

## Start the demo

Use a terminal at the repository root. For Android, use a Linux x86-64 cloud terminal or the manual GitHub Actions workflow for Rust builds. The replay UI only needs Node and installed dependencies. No wallet or API key is needed.

```sh
# Node 22.12.0, npm 10 or newer
node --version
npm ci --ignore-scripts
npm test
npm run demo
```

Open [127.0.0.1:4173](http://127.0.0.1:4173/) in the same environment, or forward port 4173 privately. Stop the server with Ctrl+C. Opening the HTML by itself will not start the local API. [Demo script](docs/demo.md).

- **Replay** computes both plans in Node from synthetic input, independently checks them and visualizes the clearing. It never submits a transaction.
- **Live** reads an existing evidence directory, verifies the saved envelopes and arithmetic, looks up the successful Testnet transaction, compares its receipt and requests a fresh post-state. It is read-only. The comparison is a reconstruction of the pre-application bids. The UI returns to replay after two minutes. Unavailable evidence or RPC never becomes a live result.
- A public repository does not automatically host the Node server. A screen recording and the public transaction links are useful even when the RPC's transaction history expires.

## Build and run the local proof

Reference platform is Ubuntu 24.04 x86-64 with git, curl, tar, a C/C++ compiler, make, pkg-config, OpenSSL headers, Node and npm. On a blank runner install those prerequisites first. The bootstrap downloads rustup if needed and checks the exact CLI binary archive digest. On machines with the pinned Rust and CLI installed, skip the bootstrap.

```sh
# From the root, with Node 22.12.0 active
bash tools/setup.sh
export PATH="$HOME/.local/kliring/bin:$HOME/.cargo/bin:$PATH"
npm ci --ignore-scripts
cargo fmt --all -- --check
npm run gate
npm run audit -- --local
```

The local gate runs JS tests, locked Rust tests, the two Stellar CLI builds and the ignored Wasm-only meter. It decodes real local Wasm output in JS, recomputes book and bid IDs from XDR and audits the original and residual rows. The meter is ignored during the ordinary unit run because it consumes the freshly built Wasm. A passing local gate produces **no Testnet proof**.

To isolate a failure, run these commands in order.

```sh
npm test
npm run test:rust
npm run build
npm run meter
```

The KLIRING build output is `target/wasm32v1-none/release/kliring.wasm`. The separate `tools/hello` canary has its own lockfile and no role in clearing. The application has one contract per round.

## Testnet only

Review the current [DoraHacks rules](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules) and [event page](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail). See [gate checklist](docs/gate.md). No third-party attestation is supplied. Run only on a network-connected runner. The next command sends real Testnet transactions using Friendbot-funded throwaway accounts. Do not supply private keys. Set the flag only if you have actually checked the rules.

```sh
RULES_REVIEWED=yes npm run live
npm run audit
npm run demo
```

Without the flag, `npm run live` still runs the technical proof and reports HOLD_RULES if it otherwise succeeds. The runner executes the local gate again, checks the Testnet passphrase and protocol 30, loads network settings, funds accounts, deploys and calls hello, deploys a fresh KLIRING instance, registers, obtains eight grants, submits 220 then 450, waits for the ledger deadline, tests a stale ID, sends **one** application operation, polls for SUCCESS, checks replay rejection in simulation and audits post-state. Allow several minutes for funding plus at least 330 seconds of ledger time from book preparation. No key is persisted. A failed run cannot resume by reconstructing these keys.

Use **Actions → Testnet proof gate → Run workflow** on a trusted branch if building from a phone. The workflow is manual. It uses no repository secret. Download the proof artifact even when a check fails. To inspect an extracted artifact from the repository root, use the folder that contains `manifest.json`.

```sh
npm run audit -- /absolute/path/to/evidence/live
EVIDENCE_DIR=/absolute/path/to/evidence/live npm run demo
```

`npm run audit` without a path expects `evidence/live` and fails if absent. It verifies archived contents offline. A successful audit cannot establish ledger inclusion independently of the supplied RPC. Inspect the public hashes, then try Live. The archive contains signed public Testnet envelopes, XDR results and metadata. Keep the entire directory together. Do not publish a partial run as a success.

## Versions and verification

| Component | Pin | How to verify |
| --- | --- | --- |
| Rust | 1.95.0 stable, wasm32v1-none | [Rust release](https://releases.rs/docs/1.95.0/), rustc -V and rustup target list --installed |
| Stellar CLI | 30.1.0 | [GitHub release](https://github.com/stellar/stellar-cli/releases/tag/v30.1.0), [release metadata and asset digest](https://api.github.com/repos/stellar/stellar-cli/releases/tags/v30.1.0), stellar --version |
| Soroban SDK and testutils | =30.0.0 | [docs.rs](https://docs.rs/soroban-sdk/30.0.0/soroban_sdk/), [registry index](https://index.crates.io/so/ro/soroban-sdk), cargo tree -p kliring |
| Node | 22.12.0 reference, supports 22.12+ | [Node release](https://nodejs.org/dist/v22.12.0/), node -v |
| JS SDK | 17.4.0 | [npm metadata](https://registry.npmjs.org/@stellar%2fstellar-sdk/17.4.0), npm view @stellar/stellar-sdk@17.4.0 version engines, npm ls @stellar/stellar-sdk |

The direct SDK pins are deliberate, not a claim that every dependency is the latest. Keep both Cargo lockfiles and package-lock.json. Cargo may select compatible newer transitive macros and host components. The exact local tool versions, SHA-256 and resource readings are in `evidence/local/report.json` after the local gate.

## Repository guide

| Path | Responsibility |
| --- | --- |
| contracts/kliring/src/lib.rs, types.rs | ABI, hashed book, authorization, phases, instance storage and events |
| contracts/kliring/src/kernel.rs | Shared checked cycle verifier |
| contracts/kliring/src/test.rs, properties.rs, meter.rs | Protocol tests, generated independent oracle, real Wasm metering |
| fixtures/book.json, oracle.json | Synthetic inputs and a separate test-only answer file |
| solver/cycles.mjs, strategies.mjs | Canonical DFS and the two deterministic strategies |
| tools/wire.mjs, rpc.mjs, gate.mjs | XDR codecs, Testnet client, evidence runner |
| tools/audit.mjs, tools.test.mjs | Independent arithmetic and archive checks, JS tests |
| tools/serve.mjs, web/ | Read-only local demo API and responsive UI |
| docs/ | [Protocol](docs/protocol.md), [gate](docs/gate.md), [60-second demo](docs/demo.md) |
| .github/workflows/ | Automatic local tests and manual Testnet runner |

## Boundaries

The contract chooses the highest **valid submitted** score. A solver may use any positive feasible delta. The bundled search considers maximal deltas only and may truncate. No proof of universal optimality, private order flow, reward mechanism or resistance to copied bids is claimed. The fixture saturates all signed caps, which independently bounds its possible score at 450. No administrator can force an application, change a registered book or undo a committed result. Revocation and execution races resolve in ledger order.

All obligations, positions and caps are public. Do not put business records or personal information in the demo. Legal discharge, identity checks, external accounting, credit risk, funding residual obligations, long-term TTL management and production security review are outside scope. The settlement witness models the residual with synthetic balances. There is no settle function and no token call. The code is a hackathon prototype under the MIT license.
