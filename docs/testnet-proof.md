# Testnet proof — 21 Dec 2026

Run locally by Muse from Astra's code (`RULES_REVIEWED=yes npm run live`, then `npm run audit`). Ephemeral Friendbot-funded testnet keypairs only; no main wallet, no real money.

- Network: Stellar Testnet, protocol 30
- Contract: `CBGZYEKFAOWYKB5RU3O2YPTU4Z6QBIFD34UIMBSZQ6IBSYPSUVJ4RQ5V`
- Hello smoke contract: `CCAUKSQVAV33YE2VYTR5L2N7VGI7GYWXDPSDBGCEV46EZ4O2STXPL5BS`
- Apply tx: `42663f33b8cf81bea6bf3f308e6609917c94f0f4da8e39420330048c78626b80`
- Explorer: https://stellar.expert/explorer/testnet/tx/42663f33b8cf81bea6bf3f308e6609917c94f0f4da8e39420330048c78626b80
- Result: gross 500 -> 50, winning score 450 (lookahead beat greedy 220), 8/8 net positions unchanged, principal moved on-chain 0.
- Resource gate: PASS (every operation far above 30% headroom; register instructions headroom 99.56%).
- Negative checks: stale bid simulation rejected (contract error 19), replay simulation rejected (contract error 23).
- Completed: 2026-12-21T03:44:43Z.
