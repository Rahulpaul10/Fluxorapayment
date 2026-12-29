import { NetworkArbitrumOne, NetworkArc, NetworkAvalanche, NetworkBase, NetworkEthereum, NetworkOptimism, NetworkPolygon, NetworkSui } from '@web3icons/react'

/** The official-looking brand mark for each bridge network (from the web3icons set the app already uses for tokens). */
const BY_KIT = { Arc: NetworkArc, Ethereum: NetworkEthereum, Base: NetworkBase, Arbitrum: NetworkArbitrumOne, Optimism: NetworkOptimism, Polygon: NetworkPolygon, Avalanche: NetworkAvalanche, Sui: NetworkSui } as const
export type BridgeLogoKey = keyof typeof BY_KIT

export function NetworkLogo({ network, size = 24 }: { network: string; size?: number }) {
  const Icon = BY_KIT[network as BridgeLogoKey]
  if (!Icon) return <span aria-hidden="true" className="inline-block rounded-full bg-white/10" style={{ width: size, height: size }} />
  return <Icon variant="branded" size={size} aria-hidden="true" />
}
