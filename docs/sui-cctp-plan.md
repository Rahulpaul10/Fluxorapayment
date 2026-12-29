# Arc ↔ Sui native USDC bridge: technical implementation plan (revision 2)

Status: **proposal for approval. No code or existing file has been changed.**
Research date: 2026-12-29. Everything below was read from Circle's and Mysten's official documentation or checked read-only against live official endpoints. Items I could not confirm are listed under "Open items" and are not assumed.

## What changed in revision 2

You asked for **no testnet in the app**. This revision:

- Ships **Arc Mainnet and Sui Mainnet only**. No testnet network, switch, constant, URL or UI is added anywhere in the app.
- **Does not add Arc Testnet** to the wallet chain list, and does not edit `src/config/networks.ts`, `src/config/wallet.ts` or `src/main.tsx`.
- Removes the testnet end-to-end phase, the build-time testnet switch and the Circle sandbox API URL from the plan.
- Replaces them with **offline, mocked and non-broadcast verification** only (section 9), and states clearly what that **cannot** prove (section 11).
- Adds an explicit security checklist (section 10) and a remaining-requirements list (section 12).
- Nothing in this plan deploys a contract or sends a real mainnet transaction. The first real transfer is yours, after your own review.

---

## 1. CCTP V1 vs V2 for Sui (resolved)

**Sui uses CCTP V2.** Evidence, all from Circle:

- Circle's Sui package reference ("CCTP Sui packages and interfaces") lists four packages: `MessageTransmitterV2`, `TokenMessengerMinterV2`, `StablecoinHandler`, `CctpExtensions`. It says the IDs "differ from CCTP V1 on Sui", which has its own separate page.
- The quickstart "Transfer USDC between Sui and Arc" calls `TokenMessengerMinterV2`, `MessageTransmitterV2` and `StablecoinHandler`, and polls Circle's Iris **v2** API.
- Circle's supported-chains page lists Sui in the main CCTP table (domain 8). The only chain it lists as V1-only is Noble (domain 4).
- The line "Noble, Sui, and Aptos still require V1" in the banner at the top of every Circle docs page is **stale**. It contradicts the pages above, so the Sui package page and the quickstart are treated as authoritative.
- CCTP V1 (Legacy) is being retired: Circle states `depositForBurn` is disabled on V1 from 2026-12-01.
- Arc is V2-only, and V1 and V2 cannot exchange messages. Arc ↔ Sui is possible only because Sui is on V2.

## 2. Verified identifiers (mainnet only)

Domain IDs (Circle "Supported blockchains and domains"): **Arc = 26, Sui = 8.**

### Sui mainnet (Circle: cctp/references/sui-packages)

| Item | ID |
| --- | --- |
| `MessageTransmitterV2` package | `0x16bcfcfc465f96281663a344641c017de84529370e11aa3879d0dce43ad6db87` |
| `TokenMessengerMinterV2` package | `0xeb14978abfe93a37c5d5bf86a0623b923553a5f0e794daac7724f1e2fdbfb830` |
| `StablecoinHandler` package | `0x185ed207c4d64fc594882ab927f9f3c6ff957aad03df8a731ba64378faeeb2bf` |
| `CctpExtensions` package | `0x194c593691aed72b23b967cacad967a93c0b17ff98180d417e91ac503ce3597d` (no state object) |
| `MessageTransmitterV2` state | `0x0c067f7d325e5b60e3179712e7783534ba1556cbb3d359d8161497e37689230c` |
| `TokenMessengerMinterV2` state | `0x06fb166941cd7bc095edc019d054a753ec3f1e4c25f28f2ecc4a6cfa0a9b1167` |
| `StablecoinHandler` state | `0xa32de8a6dd0178fb05f662929d55cddb69a25c26bde4b83f89e36d17ead94c41` |
| USDC Treasury | `0x57d6725e7a8b49a7b2a612f6bd66ab5f39fc95332ca48be421c3229d514a6de7` |
| Native USDC coin type (Circle USDC addresses page) | `0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC` |

**Independent check done (read-only):** I queried Sui mainnet's GraphQL endpoint. All four packages exist (version 1) with the expected modules (e.g. `deposit_for_burn`, `handle_receive_message`, `handler`, `rescuable`, `usdc`). Each state object exists, and its Move type names the matching package ID. The Treasury is a `Treasury<…usdc::USDC>`. The IDs in the docs match what is on chain.

### Arc mainnet

`TokenMessengerV2` `0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d`, `MessageTransmitterV2` `0x81D40F21F12A8F0E3252Bccb954D722d4c464B64`, USDC `0x3600000000000000000000000000000000000000`. These match Circle's contract-addresses page and the registry already in the app (`src/onchain-facts.ts`) and `src/lib/cctpHistory.ts`. The implementation reuses those existing constants rather than retyping them.

### Official APIs (mainnet)

- Iris `https://iris-api.circle.com` (the app already uses it).
  - `GET /v2/messages/{sourceDomain}?transactionHash=…`: attestation. For Sui the hash is the base58 digest **without `0x`**.
  - `GET /v2/burn/USDC/fees/{src}/{dst}`: fees. Called for 26→8 and 8→26: both returned tiers `1000` and `2000` with `minimumFee: 0`.
- Sui gRPC fullnode `https://fullnode.mainnet.sui.io:443`. JSON-RPC on public fullnodes is deprecated (it answers "Method not found"), so the implementation uses gRPC (`SuiGrpcClient`).
- Not used and not shipped: any Circle sandbox URL, any testnet package or state ID, any testnet fullnode.

## 3. Is Arc ↔ Sui officially supported? Yes.

Circle's quickstart "Transfer USDC between Sui and Arc" covers both directions. Circle publishes the same package set for mainnet (section 2). Constraints, all from Circle's tables:

- **Standard Transfer only.** Fast Transfer is "N/A" for both Arc and Sui.
- **Standard transfers are free** for USDC (protocol fee 0). Fees apply only to Fast Transfer.
- **No Forwarding Service for Arc → Sui.** The fee API answers "Destination domain not supported for forwarding". The user submits the mint on Sui themselves, with their own SUI for gas.
- **Sui → Arc forwarding looks available** (the fee API returns about 0.017 USDC), but Circle's docs mark Sui's forwarding column ❌ and the burn would need forwarding hook data. Not built in v1 (open item O3).
- Attestation timing, Circle's Standard Transfer table: Arc and Sui each wait 1 confirmation (about 0.5 s), then Iris attests. The UI shows Circle's figure and the live status, not an invented estimate.

## 4. Safest Sui wallet integration (Mysten official)

- **`@mysten/dapp-kit-react` 3.0.6** with **`@mysten/sui` 3.2.0** (`SuiGrpcClient`). Mysten's docs say **not** to use the bare `@mysten/dapp-kit`: it is deprecated (JSON-RPC only).
- Wallets connect through the Sui **Wallet Standard** (Slush and other compatible wallets). `signAndExecuteTransaction` returns `Transaction` or `FailedTransaction`; the code must treat `FailedTransaction` as a failure.
- Circle has **no official Sui adapter** (npm has only `adapter-viem-v2`, `adapter-solana`, `adapter-circle-wallets`). The documented path is calling the Move packages directly with `@mysten/sui`, as Circle's quickstart does.
- **Private keys never exist in the app.** Circle's quickstart uses raw private keys for scripts; the app only asks the connected wallet to sign. No test uses a real key either (section 9).
- Sui USDC can be a coin object or an **address balance** (SIP-58). The quickstart's burn uses `0x2::coin::redeem_funds`, which only works for the address balance. For real wallets the burn input is built with `tx.coin({ type, balance })`, which Mysten documents as drawing from **both**. Balance display sums both. Without a testnet, this behaviour can be checked only by offline transaction inspection and a non-broadcast simulation (section 9, O2).
- After a mint, the minted Coin is left in the wallet (no extra `send_funds` transaction).

## 5. Transfer mode, fees and route requirements

- Arc ↔ Sui: **Standard only** (`minFinalityThreshold = 2000`, `maxFee = 0`, `destinationCaller = 0x0…0`). The mode selector shows only Standard on these routes. Fast stays available for the existing EVM routes that support it.
- Quote shown: protocol fee **0 USDC** (fetched live from Iris), source gas (USDC-denominated on Arc, SUI on Sui), and the destination gas the user must hold. No forwarding fee.
- Recipient: Arc takes an EVM address, padded to bytes32. Sui takes a 32-byte Sui address (`0x` + 64 hex). Validation is per chain: an EVM address is rejected on Sui and vice versa; the zero address is rejected. A recipient other than the connected wallet needs an extra confirmation (or is disallowed, decision D3).
- **Pre-flight before burning (safety critical, since there is no forwarding):** Arc → Sui requires a connected Sui wallet holding SUI; Sui → Arc requires the connected EVM wallet to hold Arc USDC for gas. A burn that cannot be minted leaves funds waiting until someone mints.
- Completion is declared **only** after the destination transaction is confirmed (Arc receipt, or Sui status with a successful mint effect). Pending attestation, failed mint and retry each have their own state. A retry only re-submits the **mint** (the attestation is reusable), never the burn.

## 6. Independent Arc and Sui wallet connections

- Arc uses the existing wagmi + ConnectKit stack, untouched.
- Sui uses a separate `DAppKitProvider`, mounted **inside the Bridge page only** and loaded lazily, so other pages pay nothing and `src/main.tsx` is not edited. It is configured for `mainnet` only.
- The two connections share no state. The Bridge panel shows an "Arc wallet" chip and a "Sui wallet" chip, each with its own connect, switch and disconnect.
- Arc ↔ Sui needs both wallets (one signs the burn, the other signs the mint, possibly in a later session). Existing routes ask for the EVM wallet only, as now.
- A pending Sui-involved transfer is stored locally (public data only: digests, domains, amounts, recipient) so the mint can be finished after a reload.

## 7. Files

### New
| File | Purpose |
| --- | --- |
| `src/config/bridgeNetworks.ts` | A `BridgeNetwork` union used by the Bridge page only: the existing EVM networks (taken from `NETWORKS`, unchanged) plus Sui mainnet (domain, native gas token SUI, explorer, logo). Sui has no EVM chain ID, so it cannot live in `NETWORKS`. |
| `src/config/sui.ts` | Mainnet package and state IDs, coin type, gRPC URL. Copied from Circle's page. One network only. |
| `src/lib/suiCctp.ts` | Pure builders: burn and mint transactions, bytes32 padding, address validation, route rules, message checks. No React. |
| `src/lib/suiTransfers.ts` | Local store of Sui-involved transfers and their steps. |
| `src/lib/irisV2.ts` | Attestation polling and verification. |
| `src/components/bridge/SuiBridgePanel.tsx`, `SuiWalletChip.tsx`, `SuiProvider.tsx` | The Sui route UI and the lazily loaded provider. |
| `src/components/NetworkLogo.tsx` | Logo per bridge network (`NetworkSui` exists in `@web3icons/react`). |
| `scripts/test-sui-*.ts(x)` | Tests (section 9). |

### Existing files that change, and why
| File | Change |
| --- | --- |
| `package.json`, `bun.lock` | Add `@mysten/sui` and `@mysten/dapp-kit-react`, pinned exactly. |
| `src/pages/Bridge.tsx` | The From/To selectors use `BridgeNetwork`. When either side is Sui, hand off to `SuiBridgePanel`. The EVM branch keeps its current code path. |
| `src/components/BridgeFlow.tsx` | Stepper and route graphic take numeric chain ids; they must also accept a Sui end. |
| `src/lib/cctpHistory.ts` | `CCTP_DOMAINS` maps EVM chain id → domain. Add Sui (domain 8) handling so rows with source or destination domain 8 are labelled and checked correctly. Arrival check for Sui destinations (O4). |
| `src/hooks/useCctpTransfers.ts` | Merge Sui-involved transfers from the local store with the Arc burn events already read. |
| `src/pages/BridgeHistory.tsx` | Show Sui rows, Sui explorer links, and the two-sided status. |
| `README.md` (and `AGENTS.md` notes) | Document the Sui route and the new dependencies. |

### Deliberately not changed
`src/config/networks.ts`, `src/config/wallet.ts` (**no Arc Testnet, no new chains**), `src/main.tsx`, `src/lib/activity.ts` (its records are EVM `0x` hashes, so Sui transfers get their own store), `src/lib/cctpFees.ts`, `src/lib/bridgeKit.ts`, `bridgeSteps/Errors/Math`, Universal Pay, Send, Swap, Pay, the `contracts/` folder and all Solidity. No contract is deployed.

## 8. Why existing routes stay unaffected, and why no testnet leaks in

1. Sui is a **separate branch**, chosen only when one side of the selected route is Sui. Every current route (Arc, Ethereum, Base, Arbitrum, OP, Polygon, Avalanche, all directions) goes through the same `kit.estimateBridge` / `kit.bridge` code as today.
2. `NETWORKS`, the wagmi config and `main.tsx` are not edited, so wallet connection, Send, Swap, Pay and Universal Pay cannot regress.
3. The Sui libraries load lazily, only when Sui is chosen.
4. The existing bridge tests (`test:bridge`, `test:bridge-ui`, `test:cctp-fees`, `test:production`, `test:payments`, `test:wallet`) must pass unchanged. A new test asserts that selecting an EVM-only route produces identical kit calls before and after.
5. The existing "mainnets only" check in `verifyRoute` stays for the kit path.
6. **No-testnet guards (new tests):** (a) a snapshot test fails if `NETWORKS` or the wagmi chain list changes; (b) a test fails if any testnet package ID, the Circle sandbox URL, a Sui testnet fullnode URL or the words "testnet" or "devnet" appear in the new Sui files or the built bundle's Sui chunk; (c) the network selector test asserts the list is exactly the existing mainnets plus Sui mainnet.

## 9. Verification strategy without testnet and without broadcasting

Everything below runs in the sandbox, signs nothing real, and sends no transaction.

**Phase 1: pure logic and offline checks.**
- Config values, per-chain address validation, bytes32 padding, amount parsing (6 decimals, bigint, no floats), route rules (Standard only; no forwarding on Arc → Sui; recipient checks).
- Build the burn and mint transactions **offline** with `Transaction` and assert the Move call targets, type arguments and argument order against Circle's quickstart text.
- Attestation parser and message checks against real Iris response shapes (fixtures, plus read-only live `GET`s).

**Phase 2: read-only live checks against mainnet (no signing, no sending).** `GET` only: that every package and state object on Sui mainnet still exists and still matches (GraphQL), that Arc's contracts still have code and the expected addresses, Iris `/v2/burn/USDC/fees/26/8` and `/8/26`. These guard against Circle upgrading or moving packages.

**Phase 3: non-broadcast simulation (optional, needs your decision D5).**
- *Sui:* the fullnode's gRPC **simulate** call executes a built transaction against current chain state without submitting it. With a **public** address you give me (no keys), it proves the burn and mint transactions type-check and fail only for expected reasons (for example "insufficient balance"), and it answers the address-balance question (O2).
- *Arc:* simulated `eth_call` / `simulateContract` of `approve` and `depositForBurn` against a local fork of Arc mainnet with impersonated accounts and a locally funded balance. A fork is a local copy: it moves no real funds.

**Phase 4: mocked wallet UI tests (happy-dom, as the existing tests do).** A fake EVM wallet and a fake Sui wallet only **record** the signatures requested and never broadcast. Cases: Standard-only on Sui routes; recipient validation both ways; no success state before destination confirmation; duplicate-submit blocking; insufficient SUI or Arc gas blocks the burn; wrong network; rejected signature; `FailedTransaction` handling; failed mint with retry; pending attestation timeout; reload and resume; the two wallets connect and disconnect independently; the selector shows only the expected networks.

**Regression:** run every existing suite, `tsc`, lint and the production build after each phase.

## 10. Security checklist (nothing here is skipped)

1. **No private keys, seed phrases or signing material** in code, config, logs, storage or tests. The only signing is by the user's wallet.
2. **Amounts:** bigint end to end, > 0, ≤ source balance, 6 decimals, rejected if the input has more precision. A displayed amount must equal the amount in the signed transaction (checked by a test that decodes the built transaction).
3. **Recipients:** strict per-chain format, zero address and the CCTP contract/package addresses themselves rejected, an EVM address never accepted as Sui and vice versa, a visible confirmation of the full recipient, and a clear warning when it is not the connected wallet.
4. **Domains and contracts are allow-listed constants** (Arc 26, Sui 8). The destination domain in the burn must equal the selected network, enforced in code and in a test.
5. **Message verification before minting:** after Iris returns the message, the app decodes it locally and checks the source domain, destination domain, mint recipient and amount equal what the user confirmed. It refuses to submit the mint on any mismatch. It never trusts Iris' `status` alone.
6. **Replay and duplicates:** one in-flight action per transfer (single-flight lock), persisted transfer state keyed by burn transaction, and a check that the message nonce is unused on the destination before submitting the mint.
7. **Preflight gas and balance checks** before any burn (section 5).
8. **Success only after destination confirmation.** The UI never shows "complete" for a burn alone.
9. **Runtime sanity check of the Sui IDs** with a read-only gRPC `getObject` before the first Sui burn in a session: each state object's type must reference the expected package ID. A mismatch disables the Sui route with a clear message.
10. **Dependencies:** exact version pins, lockfile review, lazy load, and a note in the README. No `@mysten/dapp-kit` (deprecated).
11. **Error handling:** RPC errors, rate limits (Sui and Iris), timeouts and user rejection each map to a specific message and a safe next step, never a silent retry of a burn.
12. **Explorer links** are built only from validated digests/hashes (as `explorerTx` already does for EVM).

## 11. What this plan can and cannot prove

Phases 1 to 4 can show the code builds the right transactions, enforces the rules above, behaves correctly with mocked wallets and matches Circle's published identifiers on chain. They **cannot** show that:

- a real Sui wallet signs these transactions without complaint (wallet compatibility, address balances, O2);
- Circle's attester produces an attestation that our mint transaction accepts end to end, and how long it takes;
- the "minted on Sui" check for transfers not started in this app works (O4);
- the full Arc ↔ Sui round trip works with real funds.

Only a real mainnet transfer does that, and **that is yours to do**, after your own review. Until it succeeds in both directions and the code has had an independent review (ideally a professional audit), the Sui route will **not be described as production-ready**. I recommend shipping it **behind a flag that is off by default** (decision D4) so an unverified route is not visible to users by accident.

## 12. Remaining requirements before I proceed

**Decisions (needed from you):**
- **D1.** Approve **Standard-only** for Arc ↔ Sui (Circle's tables allow no Fast).
- **D2.** Recipient policy for v1: connected wallet only (safest), or any address with a confirmation.
- **D3.** Which Sui wallets to support and mock-test (Slush plus which others). Only wallets that implement the Wallet Standard transaction features will work.
- **D4.** Should the Sui option ship **off by default behind an environment flag** (`VITE_ENABLE_SUI_BRIDGE`) until you have verified it yourself? Default if you don't say: off.
- **D5.** Allow the optional Phase 3 non-broadcast simulation? It needs only a public Sui address from you (never keys). If not, O2 stays open until your first real transfer.

**Open items to close with Circle or by spike:**
- **O1.** Circle's banner ("Sui requires V1") vs its Sui pages (V2): resolved in favour of the pages, but worth confirming with Circle in writing before mainnet use.
- **O2.** Whether `tx.coin` works for both address-balance and coin-object USDC in real wallets.
- **O3.** Fast tier listed by the fee API for 26↔8 vs Circle's table saying Fast is N/A; and whether Sui → Arc forwarding is supported (out of v1).
- **O4.** A reliable read-only check that a Sui-side mint happened for history (used-nonce state or receive event). Spike in Phase 2. Until it passes, such history rows stay "pending".

**Preconditions already stated:**
- Your explicit go-ahead to write mainnet-referencing code (the mainnet warning applies to this whole plan).
- No contract deployment and no real mainnet transaction by me, ever. First real transfers, and any audit, are yours.
- I will report the results of every phase honestly, including anything not verified.

---

## Implementation status (2026-12-29)

Built on mainnet configuration only, behind `VITE_ENABLE_SUI_BRIDGE` (off by default). Nothing was deployed, signed or broadcast, and no funds moved.

**Resolved with evidence**
- V1 vs V2: Circle's Iris API itself labels mainnet messages from and to Sui as `cctpVersion: 2` (see `scripts/fixtures/`). The "Sui requires V1" banner on Circle's docs is stale.
- History: a transfer is "received on Sui" when its nonce is in the `used_nonces` table of Sui's MessageTransmitterV2 (read through Sui GraphQL). Checked on mainnet against a real `MessageReceived` event and against Iris's message for the same nonce (bytes32 big-endian = the u256 key).
- Message decoding was validated against a real Sui -> Ethereum mainnet message. The Sui burn token constant comes from that message (not listed in Circle's docs); a mismatch refuses the mint.

**Still open before anyone may call this production-ready**
1. A real Sui wallet (Slush; Nightly and Phantom if they expose the Sui Wallet Standard) signing the burn and mint, in both directions, with a small real transfer. Not possible in this environment.
2. Whether `tx.coin` draws correctly from both Sui coin objects and the address balance in each wallet.
3. Independent security review of the transaction builders, the message checks and the wallet integration.
4. Circle's table says Fast Transfer is not supported for Arc or Sui, while its fee API lists a Fast tier (1000) for both routes. The app uses Standard only; ask Circle if Fast is ever wanted.
5. "Clear saved data" in Settings deliberately keeps the Arc ↔ Sui transfer record, because it is how an unfinished transfer (USDC already burned) is resumed. Clearing browser storage by other means removes it; a burned transfer can then only be received with Circle's tools from the burn transaction.

---

Final audit (2026-12-29): see `docs/sui-bridge-audit.md` for the findings that were fixed, what is verified, what is not, and the production blockers.
