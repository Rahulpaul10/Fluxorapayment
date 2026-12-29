/**
 * Sui Mainnet configuration for the Arc <-> Sui USDC bridge (Circle CCTP V2).
 *
 * Every identifier below was copied from Circle's official page "CCTP Sui packages and interfaces"
 * (developers.circle.com/cctp/references/sui-packages) and "USDC contract addresses", then checked read-only against
 * Sui Mainnet (each package exists with the expected modules, and each state object's type names the matching package).
 * scripts/test-sui-cctp.ts re-verifies them on chain. Only Mainnet is configured: there is no testnet value anywhere.
 *
 * The Sui option is OFF unless VITE_ENABLE_SUI_BRIDGE=true is set in the environment.
 */

import { parseHttpsEndpoint } from '@/lib/endpoint'

/** Off by default. Turn on only after you have verified the integration and had it independently reviewed. */
export const SUI_BRIDGE_ENABLED = String(import.meta.env.VITE_ENABLE_SUI_BRIDGE ?? '').trim().toLowerCase() === 'true'

/** Circle CCTP domain ids ("Supported blockchains and domains") */
export const SUI_DOMAIN = 8
export const ARC_DOMAIN = 26

export const SUI_CCTP = {
  packages: {
    messageTransmitterV2: '0x16bcfcfc465f96281663a344641c017de84529370e11aa3879d0dce43ad6db87',
    tokenMessengerMinterV2: '0xeb14978abfe93a37c5d5bf86a0623b923553a5f0e794daac7724f1e2fdbfb830',
    stablecoinHandler: '0x185ed207c4d64fc594882ab927f9f3c6ff957aad03df8a731ba64378faeeb2bf',
    cctpExtensions: '0x194c593691aed72b23b967cacad967a93c0b17ff98180d417e91ac503ce3597d',
  },
  states: {
    messageTransmitterV2: '0x0c067f7d325e5b60e3179712e7783534ba1556cbb3d359d8161497e37689230c',
    tokenMessengerMinterV2: '0x06fb166941cd7bc095edc019d054a753ec3f1e4c25f28f2ecc4a6cfa0a9b1167',
    stablecoinHandler: '0xa32de8a6dd0178fb05f662929d55cddb69a25c26bde4b83f89e36d17ead94c41',
    usdcTreasury: '0x57d6725e7a8b49a7b2a612f6bd66ab5f39fc95332ca48be421c3229d514a6de7',
  },
  /** Native USDC on Sui (Circle "USDC contract addresses") */
  usdcType: '0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC',
  /** Fixed Sui system objects used by the CCTP calls */
  clockId: '0x6',
  denyListId: '0x403',
} as const

/**
 * How Sui USDC appears as `burnToken` in CCTP messages burned on Sui. Not listed in Circle's documentation: it is the value
 * found in real Sui-sourced mainnet messages (for example Sui digest jXZbdrgX...Ced6m), used only as a consistency check on the
 * message before a mint. If it ever differs, the mint is refused (a safe failure), never accepted blindly.
 */
export const SUI_USDC_BURN_TOKEN = '0x3f2e28d163e25042ac7c9543c15675af5aa5d3c27dbc656a67f37f4293a3fdef'

export const SUI_USDC_DECIMALS = 6
export const SUI_TYPE = '0x2::sui::SUI'
export const SUI_DECIMALS = 9

/** Every protocol identifier above. A recipient equal to one of these is refused: funds sent there would be lost. */
export const SUI_PROTOCOL_ADDRESSES: readonly string[] = [
  ...Object.values(SUI_CCTP.packages),
  ...Object.values(SUI_CCTP.states),
  SUI_CCTP.usdcType.split('::')[0],
]

export const IRIS_MAINNET = 'https://iris-api.circle.com'
const DEFAULT_GRAPHQL = 'https://graphql.mainnet.sui.io/graphql'
const DEFAULT_GRPC = 'https://fullnode.mainnet.sui.io:443'

/**
 * Production endpoints. The Sui Foundation's public endpoints are rate limited (Sui documents about 100 requests per 30
 * seconds) and "meant for development and testing", so a deployment that real people use should set both of these to
 * a Sui RPC provider (https only; a provider key goes in the URL path or query, never as user:password).
 *   VITE_SUI_GRPC_URL     transactions, balances, confirmations (gRPC)
 *   VITE_SUI_GRAPHQL_URL  used-nonce and attester reads (GraphQL)
 * Anything that is not a clean https URL is ignored and the public default is used.
 */
export const SUI_GRPC = parseHttpsEndpoint(import.meta.env.VITE_SUI_GRPC_URL, DEFAULT_GRPC)
export const SUI_GRAPHQL = parseHttpsEndpoint(import.meta.env.VITE_SUI_GRAPHQL_URL, DEFAULT_GRAPHQL)
export const SUI_GRPC_URL: string = SUI_GRPC.url
export const SUI_GRAPHQL_URL: string = SUI_GRAPHQL.url
/** true while either endpoint is still the public development one */
export const SUI_USES_PUBLIC_ENDPOINTS = SUI_GRPC.isDefault || SUI_GRAPHQL.isDefault

/** Explorer links. A digest that is not a valid base58 transaction digest yields "#". */
const DIGEST = /^[1-9A-HJ-NP-Za-km-z]{32,50}$/
export const suiTxUrl = (digest: string) => (DIGEST.test(digest) ? `https://suiscan.xyz/mainnet/tx/${digest}` : '#')
export const isSuiDigest = (digest: string) => DIGEST.test(digest)

/** Minimum SUI the wallet that submits a Sui transaction should hold (a safety margin, not a quote). 0.03 SUI. */
export const MIN_SUI_FOR_GAS = 30_000_000n
/** Minimum Arc USDC (6 decimals) the wallet that submits an Arc transaction should hold for gas. 0.05 USDC. */
export const MIN_ARC_USDC_FOR_GAS = 50_000n
