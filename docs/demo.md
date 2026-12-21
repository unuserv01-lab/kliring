# 60-second judge walkthrough

Start the server with `npm run demo`. Frame the phone vertically. Keep the evidence badge visible. Use Replay without a verified live archive. If the Testnet gate ran, tap Live once and wait for a successful receipt and state check before recording.

| Time | Action | Voiceover |
| --- | --- | --- |
| 0–8 s | Show full book and 500 in the center | “Eight suppliers owe each other 500 units. What if they could clear most of it without sending the principal?” |
| 8–17 s | Tap Greedy. Tap its first cycle. | “Everyone signs the same book and limits their exposure. This solver takes the biggest available step. It clears 220.” |
| 17–28 s | Compare winning bid. Inspect the three rows. | “A rival tests different orders. Starting with a smaller 20-unit step unlocks three cycles worth 450.” |
| 28–38 s | Tap Replay atomic clearing or Inspect verified result | “Soroban checks every leg, every cap and each member's net. Only the best submitted plan can be applied. One application commits all three cycles.” |
| 38–49 s | Show 8/8 unchanged and five remaining rows | “Gross falls to 50. The eight net changes are exactly zero. These five real residuals in the demo book still need settlement.” |
| 49–56 s | Open Settlement witness and Evidence | “A separate offline check shows one feasible order for those payments. No principal payment was sent by the contract.” |
| 56–60 s | Show the public receipt if available, otherwise the Replay badge | “Don't trust the solver. Verify the reduction.” |

For a live recording, show the actual contract ID, application hash and explorer. A successful replay is not a substitute for deployment. The read-only viewer never sends another application. To demonstrate rejection, show the saved negative.json containing code 23 next to the successful application transaction. Never label a simulation as a confirmed failed transaction.

For a phone-only build, dispatch the workflow from GitHub, download the artifact, then run the server in a private forwarded terminal. Use an English README and a video link judges can open without logging in. Do not put personal invoices, credentials, customer names or private keys in the recording.
