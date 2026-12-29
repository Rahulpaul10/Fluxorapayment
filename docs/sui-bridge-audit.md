# Arc ↔ Sui CCTP V2 bridge: final security and integration audit

Date: 2026-12-29. Scope: everything added for the Arc ↔ Sui route (`src/config/sui.ts`, `src/lib/{suiCctp,cctpMessage,attestation,irisV2,suiNonce,suiTransfers,bridgeAddress}.ts`, `src/hooks/useSuiBridge.ts`, `src/components/bridge/*`, the Bridge and Bridge history edits) plus a diff review of the existing bridge.
Method: read every line of the new code, re-fetched Circle's and Mysten's current official pages, checked every identifier against Sui Mainnet and Circle's Iris API with read-only calls, validated the message decoder and attestation scheme against REAL mainnet messages, and ran all suites. Nothing was deployed, signed or broadcast and no funds moved.

## 1. Findings that were fixed

| ID | Severity | Finding | Fix | Regression test |
| --- | --- | --- | --- | --- |
| F-01 | Medium | The attestation was only compared with the confirmed burn. Its signatures were never checked, so a bad or tampered attestation could reach the Sui wallet and cost gas (Sui cannot be simulated first, unlike Arc). | `verifyAttestation`: exactly `threshold` 65-byte signatures over keccak256(message), distinct, ascending, from the live enabled-attester set read from Sui. Run before any Sui mint is signed. | Verified against two real Circle attestations and the live Sui attester set; altered message, altered signature, wrong order, duplicate signer, too few, unknown signers, empty inputs are all refused. UI test: a forged attestation never reaches the wallet. |
| F-02 | Medium | If confirming the burn failed for a network or RPC reason, the transfer was marked "failed", which could make a person abandon USDC that was already burned. | A transfer is "failed" only when the chain reports the burn reverted. Anything unknown stays "burning", with a message, and "Continue" re-checks it. | UI tests: unknown confirmation stays open and resumes; a Sui-reported failure is marked failed. |
| F-03 | Low–Medium | The tick box and review could stay valid after the recipient, amount or a wallet account changed. | A review is bound to the exact route, amount, recipient and both wallet addresses. Any change closes it and clears the tick, even if the values later return. | UI test. |
| F-04 | Low | Message checks missed hook data, a zero nonce, the TokenMessenger sender and addressee, and Iris's event nonce. | Added all four. The Arc TokenMessenger address is checked on the Arc side of each message. | Unit tests on the real Sui message plus altered copies. |
| F-05 | Low | A retried receive could stack a second transaction while the first was still pending. | Arc: the earlier receive hash is checked first (success completes the transfer, pending blocks for 3 minutes). Sui: the digest is stored before waiting, and the nonce is checked before every submission. | Covered by the nonce and store tests. |
| F-06 | Low | Recipient validation lived only in the screen. | The engine and both transaction builders validate the recipient and the sender again. | Unit tests. |

## 2. Verified (evidence in the test suites)

- **Identifiers.** All 8 Sui package and state IDs appear in the Mainnet section of Circle's "CCTP Sui packages" page; the Sui USDC coin type and Arc USDC are in Circle's USDC page; Arc TokenMessengerV2 `0x28b5…cf5d` and MessageTransmitterV2 `0x81D4…4B64` are Circle's Arc mainnet addresses (domain 26); Sui is domain 8. Checked on chain: every package exists with the expected modules and every state object's Move type names the matching package. All of this re-runs in `bun run test:sui`.
- **CCTP version.** Circle's Iris API labels mainnet messages from and to Sui `cctpVersion: 2`. The "Sui requires V1" banner on Circle's docs is stale.
- **Transactions.** The burn and mint make the same Circle Move calls in the same order, with the same type arguments, as Circle's quickstart (compared against the live quickstart text). Standard Transfer (threshold 2000) and max fee 0 match Circle's example.
- **Message decoding** matches a real Sui → Ethereum mainnet message field for field. The attestation scheme matches real Circle attestations (keccak256, two signers, ascending order, from the Sui attester set).
- **Replay and duplicates.** CCTP nonces are consumed by the destination contracts. The app also checks the destination nonce before every receive (Sui: `used_nonces` table, validated on mainnet against a real event and Iris's message; Arc: `usedNonces`), disables double clicks, runs one action at a time, and keeps one record per burn.
- **Recovery.** A failed or declined receive returns to "ready to receive" and can be retried; the transfer survives a reload ("Unfinished transfers") and "Clear saved data" keeps it.
- **Both flows.** Arc → Sui (approve exact amount, burn, attest, receive on Sui) and Sui → Arc (burn, attest, receive on Arc) are covered with fake wallets that only record: declined prompts, preflight blocks (no SUI, no Arc gas, low balance), mismatched messages, double confirm, resume, and "no success before the destination confirms".
- **Existing routes unchanged.** The diff against the original `Bridge.tsx` is a wrapper and one extra selector option; the EVM path is the same code. `test:bridge` (79), `test:bridge-ui` (44, now also asserting no trace of Sui when the flag is off), `test:cctp-fees`, `test:production`, `test:payments`, `test:dashboard`, `test:send`, `test:account`, `test:tx` all pass.
- **Flag.** `VITE_ENABLE_SUI_BRIDGE` is read once; unset or anything other than `true` means off. It is not set in `.env`. With it off the Bridge renders the original page, nothing about Sui is shown, and the Sui code (a separate 580 kB chunk) is never requested. The main bundle contains none of the Sui transaction code.
- **Other.** No private-key, seed or secret handling in the new code; no `eval`, `innerHTML` or `window.open`; explorer and Iris URLs are built only from validated references; the only hosts contacted are Circle Iris, Sui's public gRPC and GraphQL, and suiscan links. `bun audit` shows no advisory in `@mysten/sui` or `@mysten/dapp-kit-react`.

## 3. Not verified (cannot be verified in this environment)

1. A real Sui wallet (Slush; Nightly and Phantom if they implement the Sui Wallet Standard) signing the burn and the mint. The wallet runtime mounts and lists wallets in tests, but no wallet is installed here.
2. That `tx.coin` assembles the burn amount correctly when the USDC is split between coin objects and the address balance, in each wallet.
3. The real SUI gas cost of the burn and the mint. The 0.03 SUI and 0.05 Arc USDC minimums are safety margins, not measurements.
4. The Sui burn-token value used to check Sui-sourced messages (`SUI_USDC_BURN_TOKEN`) comes from a real mainnet message, not Circle's docs. A mismatch refuses the mint (safe) but would block a valid transfer.
5. Arc-side attestations are validated by the Arc contract through the pre-wallet simulation, not by a local signature check.
6. Whether Nightly and Phantom expose Sui through the Wallet Standard in your users' browsers.
7. Behaviour under sustained rate limiting of Sui's and Circle's public endpoints (polling backs off, but no provider SLA).

## 4. Production blockers

| # | Blocker | Why it blocks |
| --- | --- | --- |
| B1 | A real, small mainnet transfer in each direction with a real Sui wallet and a real Arc wallet. | Items 1 to 3 above can only be proven this way. |
| B2 | Independent security review of the transaction builders, the message and attestation checks, and the wallet integration. | Funds are burned irreversibly; the app is the only guard before the burn. |
| B3 | Confirmation (from B1 or Circle) of `SUI_USDC_BURN_TOKEN`, and measured gas to set the minimums. | Wrong constants refuse valid transfers or allow underfunded ones. |
| B4 | A decision on production endpoints (a dedicated Sui gRPC/GraphQL provider via `VITE_SUI_GRPC_URL`, Arc RPC). | Public endpoints rate-limit; the receive step depends on them. |

Until B1 and B2 are done the flag must stay off in any build that real users can reach.

## 5. Residual risks accepted (not fixed on purpose)

- A failed burn leaves an exact-amount allowance to Circle's TokenMessenger on Arc (never unlimited).
- Arc → Sui needs the user to hold SUI and submit the receive step themselves: Circle's Forwarding Service does not support Sui as a destination.
- Transfers started outside this app are only found in history for Arc-origin burns that the scan reaches.
- Two browser tabs could both act on one unfinished transfer; the chain's nonce rule makes the second receive fail harmlessly.
- Repository-wide `bun audit` lists 61 advisories (including a critical in the Vite dev server and in `websocket-driver` via Circle's w3s SDK). None come through the Sui packages or the bridge path; they pre-date this work.
