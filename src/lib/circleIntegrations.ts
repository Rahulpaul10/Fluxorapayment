import type { View } from '@/lib/router'

/**
 * What FLUXORA really does with each Circle product. Statuses are claims about THIS app, so they are conservative:
 * "live" only when the feature works in the app today, never because Circle offers the product.
 */
export type IntegrationStatus = 'live' | 'testnet' | 'not-applicable' | 'needs-credentials' | 'not-integrated'

export const STATUS_LABEL: Record<IntegrationStatus, string> = {
  live: 'Live',
  testnet: 'Testnet',
  'not-applicable': 'Not applicable',
  'needs-credentials': 'Needs credentials',
  'not-integrated': 'Not integrated yet',
}

export interface Integration {
  id: 'arc' | 'usdc' | 'cctp' | 'gateway' | 'paymaster' | 'nanopayments' | 'agent'
  name: string
  does: string
  usage: string
  status: IntegrationStatus
  /** The status sentence shown on the card */
  statusNote: string
  docs: { label: string; url: string }
  /** A page inside FLUXORA where this integration is used */
  open?: { view: View; label: string }
}

export const INTEGRATIONS: Integration[] = [
  {
    id: 'arc',
    name: 'Arc',
    does: "Circle's stablecoin-native blockchain, where USDC is the gas token.",
    usage: 'Every wallet feature runs on Arc Mainnet (chain 5042): balances, Send, Pay, NanoPay and the final step of Universal Pay.',
    status: 'live',
    statusNote: 'Working on Arc Mainnet. The status below is read from the network.',
    docs: { label: 'Arc docs', url: 'https://docs.arc.io' },
    open: { view: 'explore', label: 'Explore Arc' },
  },
  {
    id: 'usdc',
    name: 'USDC',
    does: "Circle's regulated dollar stablecoin. On Arc it is also the native gas token.",
    usage: 'Balances, payments and bridge amounts are USDC. Before a USDC transfer FLUXORA reads Circle\'s blocklist and pause flag, and after it confirms it checks the receipt.',
    status: 'live',
    statusNote: 'Working. The contract state below is read from Arc.',
    docs: { label: 'USDC addresses', url: 'https://developers.circle.com/stablecoins/usdc-on-main-networks' },
    open: { view: 'send', label: 'Send USDC' },
  },
  {
    id: 'cctp',
    name: 'CCTP',
    does: 'Circle Cross-Chain Transfer Protocol: burns USDC on one chain and mints native USDC on another (V2).',
    usage: 'Bridge and Universal Pay move USDC with CCTP V2 through Circle\'s App Kit. Fees are checked against Circle\'s fee service, and Bridge history only calls a transfer complete after the destination chain confirms it.',
    status: 'live',
    statusNote: 'Working for mainnet routes between Arc and the other supported networks.',
    docs: { label: 'CCTP docs', url: 'https://developers.circle.com/cctp' },
    open: { view: 'universal', label: 'Universal Pay' },
  },
  {
    id: 'gateway',
    name: 'Gateway',
    does: 'A unified USDC balance across chains with fast crosschain transfers.',
    usage: 'FLUXORA does not use Gateway yet. Circle lists Arc as supported, so it could be added.',
    status: 'not-integrated',
    statusNote: 'Supported on Arc by Circle, but not built into FLUXORA.',
    docs: { label: 'Gateway docs', url: 'https://developers.circle.com/gateway' },
  },
  {
    id: 'paymaster',
    name: 'Paymaster',
    does: 'Lets users pay gas fees in USDC on chains whose native gas token is something else.',
    usage: 'Not needed here: on Arc the gas token already is USDC, so there is nothing to sponsor or swap.',
    status: 'not-applicable',
    statusNote: 'Not applicable on Arc — Arc uses USDC for gas.',
    docs: { label: 'Paymaster docs', url: 'https://developers.circle.com/paymaster' },
  },
  {
    id: 'nanopayments',
    name: 'NanoPayments',
    does: 'Gateway Nanopayments: gasless sub-cent USDC payments over x402, settled in batches.',
    usage: 'Not integrated. It needs a seller server that answers HTTP 402, and FLUXORA is a browser wallet. FLUXORA NanoPay is a separate feature of its own: small USDC payments sent as ordinary Arc transfers.',
    status: 'not-integrated',
    statusNote: 'Circle\'s Nanopayments are not used. FLUXORA NanoPay is not Circle Nanopayments.',
    docs: { label: 'Nanopayments docs', url: 'https://developers.circle.com/gateway/nanopayments' },
    open: { view: 'nanopay', label: 'FLUXORA NanoPay' },
  },
  {
    id: 'agent',
    name: 'Agent Payments',
    does: "Circle's agent stack: agent wallets and x402 payments for software that pays on its own.",
    usage: 'Not integrated. FLUXORA\'s Local Payment Assistant is its own approval-based helper that runs in your browser. It is not a Circle Agent Wallet and not a Circle AI agent.',
    status: 'not-integrated',
    statusNote: 'Circle\'s agent products are not used by FLUXORA.',
    docs: { label: 'Agent stack', url: 'https://developers.circle.com/agent-stack' },
    open: { view: 'agent', label: 'Local Payment Assistant' },
  },
]
