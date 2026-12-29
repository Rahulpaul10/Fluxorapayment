# FLUXORA

One Wallet. Every Possibility.

A DeFi wallet for Arc mainnet: send, receive, swap, bridge, and request and receive payments. It comes with its own Solidity contracts (a token and a payments contract). The contracts are written and tested but **not deployed**: you deploy them yourself, then add their addresses to the app's environment.

Built with [Arc Studio](https://studio.arc.io)

## What works today

| Feature | Status |
| --- | --- |
| Sidebar in four sections. Main menu: Dashboard, Send, Receive, Swap, Bridge, Payments, Activity and Settings. Payment infrastructure: CCTP V2 and StableFX (each jumps to its card on the dashboard). Explore: Explore Arc, Analytics and Bridge History. Testnet tools: Faucet (Circle's faucet, opens in a new tab). A collapsible left sidebar on desktop; on phones the same menu opens as a drawer from the top bar. Payments opens Pay, Universal Pay, NanoPay and Agent Pay from a tab strip | Live |
| Wallet connection (MetaMask, WalletConnect with a project id), network switching, RPC status | Live |
| Explore Arc (the home page until a wallet connects, and /explore): what Arc is, live network status and block, the ecosystem partners Arc lists, developer docs, and the latest Arc blog posts. One status pill in the top bar shows Live, Cached or Saved copy and when the content was last received; its tooltip has the source details. The page is kept short: a hero with a light animated orb, a live network strip (block, chain ID, gas token, latency, RPC addresses with copy buttons), what Arc is, the ecosystem (8 partners, then Show more, with a sticky search and a featured-partner marquee), the three newest posts with a link to the Arc blog, a collapsed developer hub (with release links) and a footer with docs and social links. Posts, docs and partners refresh every time the page opens (at most once per 5 minutes) from a feed file (`public/arc-content.json`) that you regenerate from Arc's own sites with `bun run content:feed`; developer releases come straight from GitHub | Live network data and a feed of Arc's own pages that is refreshed when you regenerate and publish it. If the feed is unreachable the last good copy stays, marked Cached |
| Dashboard "Payment features" (three cards that all work: CCTP V2, StableFX and a link to Circle's testnet faucet; features that are not built are hidden) and Circle integrations (/circle, linked from the footer's Circle credit): cards for Arc, USDC and CCTP with what each does and how FLUXORA uses it (Paymaster, NanoPayments and Agent Payments are not built, so they are not listed) | Arc, USDC and CCTP are Live; Paymaster is not applicable on Arc; Gateway, Circle's NanoPayments and Circle's agent products are not integrated |
| Universal Pay (/universal): pick a saved merchant and an amount, see the route, bridge USDC to Arc with CCTP when needed (a separate transaction), then pay the merchant on Arc (a second transaction) and get a checked receipt | Real balances, Circle's fee service and Arc receipts. Needs your wallet signature for each step |
| NanoPay (/nanopay): FLUXORA's own small-value USDC payments (units x price) to a saved merchant, with the real fee shown. Not Circle's Gateway Nanopayments | Real USDC transfers on Arc |
| Agent Pay (/agent): the Fluxora Local Payment Assistant reads an instruction such as "Pay Acme $2.50 for API usage", checks it against your saved merchants and your limit, and waits for your approval. Not a Circle Agent Wallet or AI agent | Runs in your browser; nothing is sent without your approval and wallet confirmation |
| Payment details on the transaction page: payment ID (only when FluxoraPay emitted one), amount, source and destination chain, CCTP status, status, time, merchant, and a receipt check | Read from the chain, Circle's message service and what this app recorded |
| Address book: optional merchant label per saved address | Stored in this browser |
| Dashboard (one page for everyone): hero and live network strip, four quick actions, Powered by Circle, then balances and activity (a Connect wallet prompt until a wallet is connected), What is Arc, the ecosystem and the latest three posts. With a wallet: total balance, wallet identity with Copy and QR, asset cards with Send, Swap and Bridge shortcuts, Arc Network status (block, gas token), Gas Insight from your real receipts, activity timeline, Explore Arc links, and a three-dot menu in the wallet header that opens Universal Pay, NanoPay, Agent Pay, Circle Integrations, Transaction History and Settings | Live, real chain data |
| Transaction details, Bridge history (CCTP, verified against Circle and the destination chain), Analytics, Address book, History filters, Onchain details switch (Settings) | Live, real chain data |
| Asset page: balance, USD value, contract address, token activity, Arc Explorer link | Live, real chain data |
| Send USDC and supported tokens with address and amount validation, preview, wallet signing, receipt tracking | Live |
| Receive: address, QR code, copy and share | Live |
| Swap through Uniswap pools on Arc with live quotes, slippage and minimum received | Live for USDC/EURC, USDC/WETH, USDC/cirBTC and WETH/cirBTC (existing Arc tokens, no FLUXORA token needed). Other pairs say that no pool exists |
| Bridge USDC with Circle CCTP between Arc, Ethereum, Base, Arbitrum, OP, Polygon, Avalanche | Live, quotes from Circle |
| Arc ↔ Sui USDC bridge with Circle CCTP V2 (Standard Transfer, the only mode Circle supports for these two networks). Separate Arc and Sui wallets, a review and explicit confirmation before every transfer, Circle's attestation checked against what you confirmed, and success shown only after the destination confirms. Appears in the Bridge network selectors only when `VITE_ENABLE_SUI_BRIDGE=true` | Off by default. Built on mainnet only. Verified offline, against read-only mainnet data and with mocked wallets. Audited (see docs/sui-bridge-audit.md). Not yet verified with a real Sui wallet and a real transfer, and not independently reviewed: do not call it production-ready until both are done |
| Pay: payment links and QR codes | Live |
| Pay: onchain requests and receipts | Needs your deployment ("Contract Not Deployed" until then) |
| History with search and filters | Live; scans recent Arc blocks, "Load older" goes further back |
| Settings (in the main menu): wallet connection (connected wallet, switch to Arc, disconnect, reconnect automatically on or off), live network status and supported networks, light or dark theme, security notes with a clear-saved-data option, your FluxoraPay contract name, address and live onchain status, address book and onchain details | Live; the contract shows "not set" until `VITE_FLUXORA_PAY_ADDRESS` is configured |

Mainnet moves real funds and transactions cannot be reversed. Nothing in this project is simulated or faked.

## Tech stack

React, TypeScript, Vite, Tailwind CSS, wagmi, viem, ConnectKit, Recharts, Circle App Kit, Solidity 0.8.28, OpenZeppelin, Foundry.

## Development

Prerequisites: [Bun](https://bun.sh) and [Foundry](https://book.getfoundry.sh).

```bash
bun install
cp .env.example .env        # fill in what you need; every value is public
bun run dev                 # http://localhost:5173
bun run check               # lint and typecheck
bun run build               # production build into dist/
bun run preview             # serve the production build

bun run setup:contracts     # one time: installs forge-std
forge test                  # contract tests
bun run test:tx             # transaction tracker tests (no network)
bun run test:send           # Send gas reserve: Max, near-full-balance and insufficient-balance rules (no network)
bun run test:account        # wallet account consistency: shown account, transaction sender and wallet account must match (no network)
bun run test:bridge         # bridge fee math, failure explanations, Retry gate and CCTP configuration (reads Arc)
bun run test:bridge-ui      # the Bridge page with a stand-in for Circle's kit: small amounts, failures, Retry
bun run test:sui            # Arc <-> Sui: addresses, transactions, Circle messages, read-only mainnet checks (sends nothing)
bun run test:sui-ui         # the Arc <-> Sui panel with fake wallets (they only record, never broadcast)
bun run test:sui-route      # the Sui route behind the Bridge selector, with the real Sui wallet runtime (no wallet installed)
bun run content:refresh    # read Arc's ecosystem page, blog and docs into the feed (public/arc-content.json) and the built-in copy (needs internet)
bun run content:feed       # the same, feed only (writes public/arc-content.json)
bun run test:arc-feed      # the feed's checks, refresh policy and fallbacks, plus Arc's real GitHub releases
bun run test:explore       # Explore Arc: saved content vs Arc's live pages, the page with and without a wallet
bun run test:hub           # Circle hub statuses, merchant label, NanoPay cost, assistant parser, Universal Pay routing, receipt checks
bun run test:payments      # the hub, Universal Pay, NanoPay, Agent Pay and payment details in the app, with a fake wallet that only records requests
bun run test:circle        # Circle's docs, the bridge kit and Arc agree (CCTP V2 contracts, domains, USDC, compliance reads); read only
bun run test:circle-ui     # USDC blocklist check and delivery verification in the real pages (fake wallet, nothing sent)
bun run test:cctp-fees     # Arc to Ethereum quote flow checked against Circle's fee service (read only, sends nothing)
bun run test:production     # address book, filters, tx details and CCTP status rules (no network)
bun run test:features       # receive, settings, send picker, tx details, bridge history, analytics against real Arc data (fake wallet)
bun run test:dashboard      # the dashboard and asset pages against real Arc reads (fake wallet, nothing sent)
bun run test:theme          # light theme readability: contrast of every text, badge and card color (no browser)
bun run test:pay            # Send through your own FluxoraPay contract: approval, then payment, with a fake wallet
bun run test:ui             # renders every page with a read-only test wallet against live Arc RPC
bun run test:wallet         # fake-wallet Send flow, account/network switching, duplicate-click guard
bun run gen:abis            # after changing contracts: refresh the app's ABIs
```

## Environment variables

All public. Full list and meaning in [`.env.example`](.env.example) and [`docs/CONFIGURATION.md`](docs/CONFIGURATION.md).

- `VITE_WALLETCONNECT_PROJECT_ID` (optional) enables WalletConnect
- `VITE_ENABLE_SUI_BRIDGE` (optional, default off) shows Sui in the Bridge selectors. Turn it on only after you have verified the Arc ↔ Sui route yourself and had it independently reviewed
- `VITE_SUI_GRPC_URL` (optional) your own https Sui gRPC endpoint; defaults to the public Sui mainnet fullnode
- `VITE_APP_URL` (optional) public URL shown to wallets; empty uses the page's own origin
- `VITE_ARC_RPC_URL`, `VITE_ARC_EXPLORER_URL`, `VITE_RPC_URL_<chainId>`, `VITE_EXPLORER_URL_<chainId>` (optional) network overrides
- `VITE_FLUXORA_TOKEN_ADDRESS`, `VITE_FLUXORA_PAYMENTS_ADDRESS` set after you deploy. Until the payments address is set, the Pay page shows only the direct send flow; the Request and Receipts tabs appear once it is set
- `VITE_FLUXORA_DEPLOY_BLOCK` (optional)
- `VITE_ARC_CONTENT_URL` (optional) where the Arc content feed is published. Empty uses `public/arc-content.json` in this project's GitHub repository (raw.githubusercontent.com), then the copy deployed with the site. The file is refreshed by running `bun run content:feed` (needs internet) and committing the result; no scheduled job is included in this repository
- `VITE_FLUXORA_PAY_ADDRESS` (optional) your own FluxoraPay payment contract on Arc mainnet. When set, Send pays USDC through it; when empty, Send makes a plain USDC transfer

## Documentation

- [Deploying the contracts](docs/DEPLOYMENT.md)
- [Configuration: network, RPC, wallet, addresses](docs/CONFIGURATION.md)
- [Pushing to GitHub](docs/GITHUB.md)
- [Hosting on Vercel or Netlify and adding your domain](docs/HOSTING.md)
- [Smart contracts](contracts/README.md)

## Security

Never commit private keys, seed phrases, API secrets or deployment credentials. FLUXORA never asks for them: every transaction is signed in your wallet. Get an independent audit before using the contracts with real funds.

## Deploying

Netlify: see `docs/NETLIFY.md`. Vercel and custom domains: see `docs/HOSTING.md`.

## Deploying the contracts by hand

See `docs/REMIX_DEPLOYMENT.md` for the Remix steps with your own wallet, and run `bun run verify:deployment` (read-only) afterwards to check roles and wiring.

Only need the Pay page? Deploy the single payments contract: `docs/PAYMENTS_REMIX_DEPLOYMENT.md` (source: `contracts/src/FluxoraPaymentsStandalone.sol`, flattened for Remix as described there), then check it with `bun run verify:payments`.
